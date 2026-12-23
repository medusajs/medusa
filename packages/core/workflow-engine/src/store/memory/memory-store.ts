import { retryDelayMs } from "@medusajs/utils/distributed-dispatcher"
import { ulid } from "ulid"
import { LeaseLostError } from "../../errors"
import { Clock, systemClock } from "../../runtime/clock"
import { isFinalRunStatus } from "../../runtime/transitions"
import { resumeTimer } from "../../scheduling/timers"
import { cloneValue } from "../../serialization/serializer"
import {
  changesRun,
  AcquireLeaseResult,
  ClaimedSchedule,
  ClaimTimerOptions,
  CommitResult,
  CompletionExpectation,
  CompletionResult,
  CreateRunResult,
  DEFAULT_DEAD_OUTBOX_RETENTION_MS,
  DeadOutboxRow,
  IdPolicy,
  Lease,
  LeaseRequest,
  NewRun,
  NewTimer,
  OutboxFailure,
  OutboxFilter,
  OutboxRetryPolicy,
  OutboxRow,
  OwnedStepRef,
  isDropped,
  Page,
  RunChanges,
  RunFilter,
  RunRecord,
  ScheduleRecord,
  ScheduleSpec,
  StepOutcome,
  WorkerInfo,
  StepRecord,
  StepRetryOptions,
  Store,
  TimerRecord,
  TriggerScheduleInput,
  TriggerScheduleResult,
} from "../store"

interface StoredRun {
  run: RunRecord
  steps: Map<string, StepRecord>
  lease: { owner: string; token: string; expiresAt: number } | null
}

interface StoredTimer extends TimerRecord {
  generation: number
  createdAt: number
  claimedBy: string | null
  claimedUntil: number | null
}

interface StoredOutboxRow extends OutboxRow {
  status: "staged" | "ready" | "dead"
  claimedBy: string | null
  claimedUntil: number | null
  attempts: number
  lastError: unknown
  createdAt: number
  updatedAt: number
}

interface StoredSchedule extends ScheduleRecord {
  claimedBy: string | null
  claimedUntil: number | null
}

/**
 * Store kept in this process. Values are copied in and out, as a database
 * would. Several engines in one process can share it, so recovery works as it
 * does with Postgres; nothing outlives the process.
 */
// Statuses of a step whose async handler an instance may still run.
const OWNED_STATUSES: ReadonlySet<string> = new Set(["waiting", "compensating"])

/**
 * A waiting step whose handler is lost becomes an interrupted attempt; a
 * compensating one only stops waiting for its handler.
 */
function freeOwnedStep(step: { status: string; owner?: string | null }) {
  if (step.status === "waiting") {
    step.status = "running"
  }
  step.owner = null
}

export class MemoryStore implements Store {
  #runs = new Map<string, StoredRun>()
  // When each step was last written by a commit, by `<runId>:<stepId>`.
  #stepWrittenAt = new Map<string, number>()
  #heartbeats = new Map<string, { at: number; mode: string }>()
  #timers = new Map<string, StoredTimer>()
  #schedules = new Map<string, StoredSchedule>()
  #outbox = new Map<string, StoredOutboxRow>()
  #clock: Clock

  constructor(options: { clock?: Clock } = {}) {
    this.#clock = options.clock ?? systemClock
  }

  async now() {
    return new Date(this.#clock.now())
  }

  async createRun(
    newRun: NewRun,
    policy: IdPolicy,
    leaseRequest?: LeaseRequest,
    timers: NewTimer[] = []
  ): Promise<CreateRunResult> {
    // As in Postgres, at most one run of a workflow is active per transaction
    // id, whatever the policy.
    const existing = this.#latest(newRun.workflowId, newRun.transactionId)
    if (existing && !isFinalRunStatus(existing.run.status)) {
      return { kind: "running", run: this.#export(existing, true) }
    }
    if (
      existing &&
      policy.unique &&
      policy.idempotent &&
      !existing.run.flags?.interrupted
    ) {
      return { kind: "finished", run: this.#export(existing, true) }
    }

    const now = new Date(this.#clock.now())
    const stored: StoredRun = {
      run: {
        ...this.#newRunRecord(newRun, now),
        createdAt: now,
        updatedAt: now,
        finishedAt: null,
        retainUntil: null,
      },
      steps: new Map(),
      lease: null,
    }

    let lease: Lease | null = null
    if (leaseRequest) {
      lease = { runId: newRun.id, owner: leaseRequest.owner, token: ulid() }
      stored.lease = {
        owner: lease.owner,
        token: lease.token,
        expiresAt: this.#clock.now() + leaseRequest.ttlMs,
      }
    }

    this.#runs.set(newRun.id, stored)
    this.#writeTimers(timers, now.getTime())
    return { kind: "created", run: this.#export(stored, false), lease }
  }

  async loadRun(runId: string, opts: { steps?: boolean } = {}) {
    const stored = this.#runs.get(runId)
    return stored ? this.#export(stored, !!opts.steps) : null
  }

  async findRun(
    workflowId: string,
    transactionId: string,
    opts: { steps?: boolean } = {}
  ) {
    const stored = this.#latest(workflowId, transactionId)
    return stored ? this.#export(stored, !!opts.steps) : null
  }

  async commit(lease: Lease, changes: RunChanges): Promise<CommitResult> {
    const stored = this.#runs.get(lease.runId)
    if (!stored || stored.lease?.token !== lease.token) {
      throw new LeaseLostError(lease.runId)
    }

    const { stage, drop, readyGroup, discardGroup, claim } =
      changes.outbox ?? {}
    for (const filter of drop ?? []) {
      this.#deleteRows({ runId: lease.runId, ...filter })
    }
    this.#stageRows(
      (stage ?? []).filter(
        (row) => row.groupId !== discardGroup && !isDropped(row, drop)
      )
    )
    let claimedOutbox: OutboxRow[] = []
    if (readyGroup) {
      this.#readyGroup(readyGroup)
      if (claim) {
        claimedOutbox = this.#claimRows(
          claim.owner,
          Infinity,
          claim.claimMs,
          readyGroup
        )
      }
    }
    if (discardGroup) {
      this.#deleteRows({ groupId: discardGroup })
    }
    const result: CommitResult = {
      cancelRequested: !!stored.run.cancelRequestedAt,
      ...(claimedOutbox.length ? { claimedOutbox } : {}),
      ...(changes.completeParent
        ? { parentCompletion: this.#completeParent(changes.completeParent) }
        : {}),
    }

    // A deleted run takes all its timers with it, and its other changes are
    // not applied.
    if (changes.delete) {
      this.#deleteRun(lease.runId)
      return result
    }

    if (changes.deleteRunTimers) {
      this.#deleteRunTimers(
        lease.runId,
        changes.status === "succeeded" && !!stored.run.cancelRequestedAt
      )
    }
    for (const id of changes.deleteTimers ?? []) {
      this.#timers.delete(id)
    }
    const completed = changes.completeTimer
    if (
      completed &&
      !(changes.timers ?? []).some((timer) => timer.id === completed.id) &&
      this.#timers.get(completed.id)?.runId === lease.runId &&
      this.#timers.get(completed.id)?.generation === completed.generation
    ) {
      this.#timers.delete(completed.id)
    }
    this.#writeTimers(changes.timers ?? [])

    this.#applyChanges(stored, changes)
    if (changes.releaseLease) {
      stored.lease = null
    }
    return { ...result, cancelRequested: !!stored.run.cancelRequestedAt }
  }

  #deleteRunTimers(runId: string, keepResume = false) {
    for (const [id, timer] of this.#timers) {
      if (timer.runId === runId && !(keepResume && timer.kind === "resume")) {
        this.#timers.delete(id)
      }
    }
  }

  #completeParent({
    runId,
    stepId,
    outcome,
    attempt,
  }: NonNullable<RunChanges["completeParent"]>): CompletionResult {
    const result = this.#completeStep(runId, stepId, outcome, {
      attempt: this.#adoptingAttempt(runId, stepId, attempt),
    })
    const parent = this.#runs.get(runId)
    if (!result.ok || !parent) {
      return result
    }
    const [timerGeneration] = this.#writeTimers([resumeTimer(parent.run, 0)])
    return { ...result, timerGeneration }
  }

  async completeWaitingStep(
    runId: string,
    stepId: string,
    outcome: StepOutcome,
    timer?: NewTimer,
    expect: CompletionExpectation = {}
  ): Promise<CompletionResult> {
    const result = this.#completeStep(runId, stepId, outcome, expect)
    return result.ok && timer
      ? { ...result, timerGeneration: this.#writeTimers([timer])[0] }
      : result
  }

  /**
   * The step's attempt when it is later than `attempt` and no child of the
   * step was started for an attempt after it, otherwise `attempt`.
   */
  #adoptingAttempt(runId: string, stepId: string, attempt?: number) {
    const current = this.#runs.get(runId)?.steps.get(stepId)?.attempt
    if (attempt === undefined || current === undefined || current <= attempt) {
      return attempt
    }
    for (const { run } of this.#runs.values()) {
      if (
        run.parentRunId === runId &&
        run.parentStepId === stepId &&
        typeof run.parentStepAttempt === "number" &&
        run.parentStepAttempt > attempt
      ) {
        return attempt
      }
    }
    return current
  }

  #completeStep(
    runId: string,
    stepId: string,
    outcome: StepOutcome,
    expect: CompletionExpectation
  ): CompletionResult {
    const stored = this.#runs.get(runId)
    const step = stored?.steps.get(stepId)
    if (!stored || !step) {
      return { ok: false }
    }
    if (
      step.status !== "waiting" ||
      (expect.attempt !== undefined && step.attempt !== expect.attempt) ||
      (expect.owner !== undefined && step.owner !== expect.owner)
    ) {
      return { ok: false, status: step.status }
    }

    const now = new Date(this.#clock.now())
    if (outcome.kind === "output") {
      step.status = "succeeded"
      step.output = cloneValue(outcome.output)
      step.compensateInput = cloneValue(outcome.compensateInput)
      step.error = null
    } else if (outcome.kind === "skip") {
      step.status = "skipped"
      step.skipReason = "condition"
    } else {
      step.status = outcome.timedOut ? "timed_out" : "failed"
      step.error = cloneValue(outcome.error)
      step.pendingFailure = { permanent: outcome.permanent }
    }
    step.owner = null
    step.finishedAt = now
    stored.run.updatedAt = now
    return { ok: true, status: step.status }
  }

  async requestStepRetry(
    runId: string,
    stepId: string,
    timer?: NewTimer,
    opts: StepRetryOptions = {}
  ): Promise<CompletionResult> {
    const stored = this.#runs.get(runId)
    const step = stored?.steps.get(stepId)
    if (!stored || !step) {
      return { ok: false }
    }
    if (step.status !== "retry_scheduled" && step.status !== "waiting") {
      return { ok: false, status: step.status }
    }
    for (const id of opts.deleteTimers ?? []) {
      if (this.#timers.get(id)?.runId === runId) {
        this.#timers.delete(id)
      }
    }

    step.status = "pending"
    step.pendingFailure = null
    step.owner = null
    stored.run.updatedAt = new Date(this.#clock.now())
    return {
      ok: true,
      status: step.status,
      timerGeneration: timer ? this.#writeTimers([timer])[0] : undefined,
    }
  }

  async requestCancel(runId: string, timer?: NewTimer) {
    const stored = this.#runs.get(runId)
    if (!stored) {
      return
    }
    stored.run.cancelRequestedAt ??= new Date(this.#clock.now())
    stored.run.updatedAt = new Date(this.#clock.now())
    if (timer) {
      this.#writeTimers([timer])
    }
  }

  async requestCompensationRetry(runId: string, timer?: NewTimer) {
    const stored = this.#runs.get(runId)
    const failed = [...(stored?.steps.values() ?? [])].filter(
      (step) => step.status === "compensation_failed"
    )
    if (!stored || stored.run.status !== "failed" || !failed.length) {
      return false
    }
    for (const step of failed) {
      step.status = "compensating"
    }
    const { compensationAttempts: _, ...flags } = stored.run.flags ?? {}
    stored.run.flags = flags
    stored.run.status = "compensating"
    stored.run.finishedAt = null
    stored.run.retainUntil = null
    stored.run.updatedAt = new Date(this.#clock.now())
    if (timer) {
      this.#writeTimers([timer])
    }
    return true
  }

  async acquireLease(
    runId: string,
    owner: string,
    ttlMs: number,
    opts: { force?: boolean; load?: boolean } = {}
  ): Promise<AcquireLeaseResult> {
    const stored = this.#runs.get(runId)
    if (!stored) {
      return { ok: false, reason: "missing" }
    }

    const now = this.#clock.now()
    if (!opts.force && stored.lease && stored.lease.expiresAt > now) {
      return { ok: false, reason: "held" }
    }

    const lease = { runId, owner, token: ulid() }
    stored.lease = { owner, token: lease.token, expiresAt: now + ttlMs }
    return {
      ok: true,
      lease,
      now: new Date(now),
      ...(opts.load ? { run: this.#export(stored, true) } : {}),
    }
  }

  async releaseLease(lease: Lease) {
    const stored = this.#runs.get(lease.runId)
    if (stored?.lease?.token === lease.token) {
      stored.lease = null
    }
  }

  async releaseLeasesOf(owner: string) {
    const released: string[] = []
    for (const stored of this.#runs.values()) {
      if (stored.lease?.owner === owner) {
        stored.lease = null
        released.push(stored.run.id)
      }
    }
    return released
  }

  async queryRuns(
    filter: RunFilter,
    page: Page = {}
  ): Promise<[RunRecord[], number]> {
    const toList = (value?: string | string[]) =>
      value === undefined ? undefined : Array.isArray(value) ? value : [value]
    const workflowIds = toList(filter.workflowId)
    const transactionIds = toList(filter.transactionId)
    const q = filter.q?.toLowerCase()

    const matches = [...this.#runs.values()].filter(({ run }) => {
      return (
        (!filter.ids || filter.ids.includes(run.id)) &&
        (!workflowIds || workflowIds.includes(run.workflowId)) &&
        (!transactionIds || transactionIds.includes(run.transactionId)) &&
        (!filter.status || filter.status.includes(run.status)) &&
        (!filter.statusNot || !filter.statusNot.includes(run.status)) &&
        (!filter.parentRunId || run.parentRunId === filter.parentRunId) &&
        (!q ||
          run.workflowId.toLowerCase().includes(q) ||
          run.transactionId.toLowerCase().includes(q)) &&
        (!filter.createdAfter || run.createdAt >= filter.createdAfter) &&
        (!filter.createdBefore || run.createdAt <= filter.createdBefore)
      )
    })

    const direction = page.order === "asc" ? 1 : -1
    const field = page.orderBy === "updated_at" ? "updatedAt" : "createdAt"
    matches.sort(
      (a, b) =>
        direction *
        (a.run[field].getTime() - b.run[field].getTime() ||
          (a.run.id < b.run.id ? -1 : a.run.id > b.run.id ? 1 : 0))
    )

    const offset = page.offset ?? 0
    const sliced =
      page.limit === undefined
        ? matches.slice(offset)
        : matches.slice(offset, offset + page.limit)

    return [
      sliced.map((stored) => this.#export(stored, !!page.withSteps)),
      Math.min(matches.length, 10_001),
    ]
  }

  async deleteExpired(opts: { batchSize?: number; maxBatches?: number } = {}) {
    const now = this.#clock.now()
    const limit =
      (opts.batchSize ?? Number.POSITIVE_INFINITY) *
      (opts.maxBatches ?? Number.POSITIVE_INFINITY)
    const expired = [...this.#runs.values()]
      .filter(
        ({ run }) =>
          isFinalRunStatus(run.status) &&
          run.retainUntil &&
          run.retainUntil.getTime() <= now
      )
      .sort(
        (a, b) => a.run.retainUntil!.getTime() - b.run.retainUntil!.getTime()
      )
      .slice(0, limit)
    for (const { run } of expired) {
      this.#deleteRun(run.id)
    }
    return expired.length
  }

  /**
   * Runs take their timers with them here, so only stale staged messages of
   * groups without a stored run, and dead messages past their retention, are
   * left to delete.
   */
  async deleteOrphans(opts: {
    limit: number
    outboxStaleMs: number
    deadOutboxRetentionMs?: number
  }) {
    const now = this.#clock.now()
    const deadBefore =
      now - (opts.deadOutboxRetentionMs ?? DEFAULT_DEAD_OUTBOX_RETENTION_MS)
    const staleBefore = now - opts.outboxStaleMs
    const liveGroups = new Set<string>()
    for (const row of this.#outbox.values()) {
      if (this.#runs.has(row.runId)) {
        liveGroups.add(row.groupId)
      }
    }

    let staged = 0
    let dead = 0
    for (const [id, row] of this.#outbox) {
      if (
        staged < opts.limit &&
        row.status === "staged" &&
        row.createdAt < staleBefore &&
        !liveGroups.has(row.groupId)
      ) {
        this.#outbox.delete(id)
        staged++
      } else if (
        dead < opts.limit &&
        row.status === "dead" &&
        row.updatedAt < deadBefore
      ) {
        this.#outbox.delete(id)
        dead++
      }
    }
    return staged + dead
  }

  async scheduleTimers(
    timers: NewTimer[],
    opts: { onlyEarlier?: boolean } = {}
  ) {
    this.#writeTimers(
      opts.onlyEarlier
        ? timers.filter((timer) => {
            const existing = this.#timers.get(timer.id)
            return (
              !existing ||
              this.#clock.now() + timer.delayMs < existing.dueAt.getTime()
            )
          })
        : timers
    )
  }

  async claimDueTimers(
    owner: string,
    limit: number,
    known: Array<{ workflowId: string; hash: string }>,
    opts: ClaimTimerOptions
  ) {
    const now = this.#clock.now()
    const hashes = new Map(known.map((k) => [k.workflowId, k.hash]))
    const loadable = new Set(opts.loadable ?? [])
    const due = [...this.#timers.values()]
      .filter((timer) => {
        if (timer.dueAt.getTime() > now) {
          return false
        }
        if (
          timer.claimedUntil !== null &&
          timer.claimedUntil >= now &&
          !this.#ownerTimedOut(timer.claimedBy, now, opts.ownerTimeoutMs)
        ) {
          return false
        }
        if (loadable.has(timer.workflowId)) {
          return true
        }
        const hash = hashes.get(timer.workflowId)
        if (hash === undefined) {
          return false
        }
        return (
          hash === timer.definitionHash ||
          timer.createdAt <= now - opts.mismatchGraceMs
        )
      })
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
      .slice(0, limit)

    for (const timer of due) {
      timer.claimedBy = owner
      timer.claimedUntil = now + opts.claimMs
    }
    return due.map((timer) => this.#exportTimer(timer))
  }

  #ownerTimedOut(owner: string | null, now: number, timeoutMs?: number) {
    const beat = owner ? this.#heartbeats.get(owner) : undefined
    return timeoutMs !== undefined && !!beat && beat.at < now - timeoutMs
  }

  async completeTimer(id: string, generation: number) {
    const timer = this.#timers.get(id)
    if (!timer || timer.generation !== generation) {
      return false
    }
    this.#timers.delete(id)
    return true
  }

  async deferTimer(id: string, generation: number, delayMs: number) {
    const timer = this.#timers.get(id)
    if (timer && timer.generation === generation) {
      timer.claimedBy = null
      timer.claimedUntil = null
      timer.dueAt = new Date(this.#clock.now() + delayMs)
    }
  }

  /**
   * Lets the dispatcher sleep until the next timer instead of polling. With
   * `workflowIds`, only timers of those workflows count, as others are never
   * claimed by the caller.
   */
  async nextTimerDueAt(workflowIds?: string[]) {
    const workflows = workflowIds ? new Set(workflowIds) : null
    let next: Date | null = null
    for (const timer of this.#timers.values()) {
      if (workflows && !workflows.has(timer.workflowId)) {
        continue
      }
      const due =
        timer.claimedUntil !== null
          ? new Date(Math.max(timer.dueAt.getTime(), timer.claimedUntil))
          : timer.dueAt
      if (!next || due < next) {
        next = due
      }
    }
    return next
  }

  async nextWorkDueAt(due: {
    known: Array<{ workflowId: string; hash: string }>
    loadable: string[]
    mismatchGraceMs: number
    scheduledWorkflowIds: string[]
  }) {
    const hashes = new Map(due.known.map((k) => [k.workflowId, k.hash]))
    const loadable = new Set(due.loadable)
    let next: number | null = null
    const consider = (at: number) => {
      if (next === null || at < next) {
        next = at
      }
    }
    for (const timer of this.#timers.values()) {
      const hash = hashes.get(timer.workflowId)
      if (!loadable.has(timer.workflowId) && hash === undefined) {
        continue
      }
      const claimable =
        loadable.has(timer.workflowId) || hash === timer.definitionHash
          ? 0
          : timer.createdAt + due.mismatchGraceMs
      consider(
        Math.max(timer.dueAt.getTime(), timer.claimedUntil ?? 0, claimable)
      )
    }
    for (const schedule of this.#schedules.values()) {
      if (
        !due.scheduledWorkflowIds.includes(schedule.workflowId) ||
        !schedule.nextFireAt ||
        (schedule.remaining !== null && schedule.remaining <= 0)
      ) {
        continue
      }
      consider(
        Math.max(schedule.nextFireAt.getTime(), schedule.claimedUntil ?? 0)
      )
    }
    return next === null ? null : new Date(next)
  }

  async upsertSchedule(spec: ScheduleSpec, nextFireAt: Date | null) {
    const existing = this.#schedules.get(spec.workflowId)
    const now = new Date(this.#clock.now())
    const changed =
      !existing ||
      existing.cron !== (spec.cron ?? null) ||
      existing.intervalMs !== (spec.intervalMs ?? null) ||
      existing.numberOfExecutions !== (spec.numberOfExecutions ?? null)

    this.#schedules.set(spec.workflowId, {
      workflowId: spec.workflowId,
      cron: spec.cron ?? null,
      intervalMs: spec.intervalMs ?? null,
      concurrency: spec.concurrency,
      numberOfExecutions: spec.numberOfExecutions ?? null,
      definitionHash: spec.definitionHash,
      remaining: changed
        ? (spec.numberOfExecutions ?? null)
        : existing!.remaining,
      nextFireAt: changed ? nextFireAt : existing!.nextFireAt,
      lastTransactionId: existing?.lastTransactionId ?? null,
      lastSeenAt: now,
      claimedBy: existing?.claimedBy ?? null,
      claimedUntil: existing?.claimedUntil ?? null,
    })
  }

  async removeSchedule(workflowId: string) {
    this.#schedules.delete(workflowId)
  }

  async listSchedules(): Promise<ScheduleRecord[]> {
    return [...this.#schedules.values()]
      .sort((a, b) => (a.workflowId < b.workflowId ? -1 : 1))
      .map((schedule) => this.#exportSchedule(schedule))
  }

  async claimDueSchedules(
    owner: string,
    limit: number,
    workflowIds: string[],
    claimMs: number
  ): Promise<ClaimedSchedule[]> {
    const now = this.#clock.now()
    const claimed: ClaimedSchedule[] = []
    for (const schedule of this.#schedules.values()) {
      if (claimed.length >= limit) {
        break
      }
      if (
        !workflowIds.includes(schedule.workflowId) ||
        !schedule.nextFireAt ||
        schedule.nextFireAt.getTime() > now ||
        (schedule.claimedUntil !== null && schedule.claimedUntil >= now) ||
        (schedule.remaining !== null && schedule.remaining <= 0)
      ) {
        continue
      }
      schedule.claimedBy = owner
      schedule.claimedUntil = now + claimMs
      claimed.push({
        schedule: this.#exportSchedule(schedule),
        now: new Date(now),
      })
    }
    return claimed
  }

  async triggerSchedule(
    input: TriggerScheduleInput
  ): Promise<TriggerScheduleResult> {
    const schedule = this.#schedules.get(input.workflowId)
    if (!schedule || schedule.claimedBy !== input.owner) {
      return { kind: "lost" }
    }

    const {
      run: newRun,
      lease: leaseRequest,
      timers = [],
      forbidIfActive,
    } = input.fire

    if (forbidIfActive && schedule.lastTransactionId) {
      const previous = this.#latest(
        schedule.workflowId,
        schedule.lastTransactionId
      )
      if (previous && !isFinalRunStatus(previous.run.status)) {
        schedule.nextFireAt = input.nextFireAt
        schedule.claimedBy = null
        schedule.claimedUntil = null
        return { kind: "skipped", reason: "active" }
      }
    }

    const nextRemaining =
      schedule.remaining !== null ? schedule.remaining - 1 : null
    schedule.nextFireAt = nextRemaining === 0 ? null : input.nextFireAt
    schedule.remaining = nextRemaining
    schedule.lastTransactionId = newRun.transactionId
    schedule.claimedBy = null
    schedule.claimedUntil = null

    const existing = this.#latest(newRun.workflowId, newRun.transactionId)
    if (existing && !isFinalRunStatus(existing.run.status)) {
      return { kind: "duplicate" }
    }

    const now = new Date(this.#clock.now())
    const lease: Lease = {
      runId: newRun.id,
      owner: leaseRequest.owner,
      token: ulid(),
    }
    const stored: StoredRun = {
      run: {
        ...this.#newRunRecord(newRun, now),
        createdAt: now,
        updatedAt: now,
        finishedAt: null,
        retainUntil: null,
      },
      steps: new Map(),
      lease: {
        owner: lease.owner,
        token: lease.token,
        expiresAt: this.#clock.now() + leaseRequest.ttlMs,
      },
    }
    this.#runs.set(newRun.id, stored)
    this.#writeTimers(timers)
    return { kind: "created", run: this.#export(stored, false), lease }
  }

  async touchSchedules(workflowIds: string[]) {
    const now = new Date(this.#clock.now())
    for (const id of workflowIds) {
      const schedule = this.#schedules.get(id)
      if (schedule) {
        schedule.lastSeenAt = now
      }
    }
  }

  async deleteStaleSchedules(olderThan: Date) {
    let deleted = 0
    for (const [id, schedule] of this.#schedules) {
      if (schedule.lastSeenAt < olderThan) {
        this.#schedules.delete(id)
        deleted++
      }
    }
    return deleted
  }

  async heartbeat(
    worker: WorkerInfo,
    opts: { liveMs: number; renewRunIds?: string[]; leaseTtlMs?: number }
  ) {
    const now = this.#clock.now()
    this.#heartbeats.set(worker.id, { at: now, mode: worker.mode })
    if (opts.renewRunIds?.length) {
      const ttlMs = opts.leaseTtlMs ?? opts.liveMs
      for (const runId of opts.renewRunIds) {
        const stored = this.#runs.get(runId)
        if (stored?.lease && stored.lease.owner === worker.id) {
          stored.lease.expiresAt = now + ttlMs
        }
      }
    }
    const live = [...this.#heartbeats]
      .filter(
        ([, beat]) => beat.at > now - opts.liveMs && beat.mode !== "server"
      )
      .map(([id]) => id)
      .sort()
    return { reaper: live.at(0) ?? null }
  }

  async removeWorker(workerId: string) {
    this.#heartbeats.delete(workerId)
  }

  async refreshWorkerHeartbeats() {
    const now = this.#clock.now()
    for (const beat of this.#heartbeats.values()) {
      beat.at = now
    }
  }

  async deleteStaleWorkers(heartbeatCutoff: Date) {
    let deleted = 0
    for (const [id, beat] of this.#heartbeats) {
      if (beat.at < heartbeatCutoff.getTime()) {
        this.#heartbeats.delete(id)
        deleted++
      }
    }
    return deleted
  }

  async scheduleExpiredLeaseResumes(
    limit: number,
    opts: { cancel?: boolean } = {}
  ) {
    const now = this.#clock.now()
    const expired = [...this.#runs.values()]
      .filter(
        ({ run, lease }) =>
          (run.status === "running" || run.status === "compensating") &&
          (!lease || lease.expiresAt < now) &&
          !this.#timers.has(`resume:${run.id}`)
      )
      .sort(
        (a, b) =>
          (a.lease?.expiresAt ?? -Infinity) -
            (b.lease?.expiresAt ?? -Infinity) ||
          (a.run.id < b.run.id ? -1 : a.run.id > b.run.id ? 1 : 0)
      )
      .slice(0, limit)
    if (opts.cancel) {
      for (const { run, lease } of expired) {
        if (run.status === "running" && lease) {
          run.cancelRequestedAt ??= new Date(now)
          run.updatedAt = new Date(now)
        }
      }
    }
    this.#writeTimers(expired.map(({ run }) => resumeTimer(run, 0)))
    return expired.map(({ run }) => run.id)
  }

  async scheduleStrandedResumes(after: string | null, limit: number) {
    const now = this.#clock.now()
    const page = [...this.#runs.values()]
      .filter(
        ({ run }) => run.status === "waiting" && (!after || run.id > after)
      )
      .sort((a, b) => (a.run.id < b.run.id ? -1 : 1))
      .slice(0, limit)
    const stranded = page.filter(({ run, lease, steps }) => {
      const timed = [...this.#timers.values()].some(
        (timer) =>
          timer.runId === run.id &&
          (timer.kind === "resume" || timer.kind === "retry")
      )
      const statuses = [...steps.values()].map((step) => step.status)
      return (
        (!lease || lease.expiresAt < now) &&
        !timed &&
        (statuses.includes("running") ||
          !statuses.some((s) => s === "waiting" || s === "retry_scheduled"))
      )
    })
    this.#writeTimers(stranded.map(({ run }) => resumeTimer(run, 0)))
    return {
      runIds: stranded.map(({ run }) => run.id),
      last: page.length < limit ? null : page[page.length - 1].run.id,
    }
  }

  async recoverOrphanedSteps(heartbeatCutoff: Date) {
    const cutoff = heartbeatCutoff.getTime()
    const recovered = new Set<string>()
    for (const stored of this.#runs.values()) {
      for (const step of stored.steps.values()) {
        if (!OWNED_STATUSES.has(step.status) || !step.owner) {
          continue
        }
        const beat = this.#heartbeats.get(step.owner)
        if (beat && beat.at > cutoff) {
          continue
        }
        freeOwnedStep(step)
        recovered.add(stored.run.id)
      }
    }
    const now = this.#clock.now()
    this.#writeTimers(
      [...recovered]
        .map((runId) => this.#runs.get(runId)!.run)
        .filter((run) => {
          const existing = this.#timers.get(`resume:${run.id}`)
          return !existing || existing.dueAt.getTime() > now
        })
        .map((run) => resumeTimer(run, 0))
    )
    return [...recovered]
  }

  async recoverUnstartedSteps(
    owner: string,
    running: OwnedStepRef[],
    minAgeMs: number
  ) {
    const now = this.#clock.now()
    const live = new Set(
      running.map((r) => `${r.runId}:${r.stepId}:${r.attempt}`)
    )
    const recovered = new Set<string>()
    for (const stored of this.#runs.values()) {
      for (const step of stored.steps.values()) {
        const key = `${stored.run.id}:${step.stepId}`
        if (
          !OWNED_STATUSES.has(step.status) ||
          step.owner !== owner ||
          live.has(`${key}:${step.attempt}`) ||
          (this.#stepWrittenAt.get(key) ?? 0) > now - minAgeMs
        ) {
          continue
        }
        freeOwnedStep(step)
        recovered.add(stored.run.id)
      }
    }
    this.#writeTimers(
      [...recovered].map((runId) => resumeTimer(this.#runs.get(runId)!.run, 0))
    )
    return [...recovered]
  }

  async clearStepOwner(
    runId: string,
    stepId: string,
    attempt: number,
    output?: { output: unknown; compensateInput: unknown }
  ) {
    const stored = this.#runs.get(runId)
    const step = stored?.steps.get(stepId)
    if (
      !step?.owner ||
      !OWNED_STATUSES.has(step.status) ||
      step.attempt !== attempt
    ) {
      return false
    }
    step.owner = null
    if (step.status !== "compensating") {
      return false
    }
    if (output && !hasOutput(step)) {
      step.output = cloneValue(output.output)
      step.compensateInput = cloneValue(output.compensateInput)
    }
    const existing = this.#timers.get(`resume:${runId}`)
    if (!existing || existing.dueAt.getTime() > this.#clock.now()) {
      this.#writeTimers([resumeTimer(stored!.run, 0)])
    }
    return true
  }

  async stageOutbox(rows: OutboxRow[]) {
    this.#stageRows(rows)
  }

  // Commits apply their outbox changes through these, as one write does in
  // Postgres.
  #stageRows(rows: OutboxRow[]) {
    const now = this.#clock.now()
    for (const row of rows) {
      this.#outbox.set(row.id, {
        ...cloneValue(row),
        status: "staged",
        claimedBy: null,
        claimedUntil: null,
        attempts: 0,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      })
    }
  }

  async deleteOutbox(filter: OutboxFilter) {
    this.#deleteRows(filter)
  }

  #deleteRows(filter: OutboxFilter) {
    // As in Postgres, an empty filter deletes nothing.
    if (Object.values(filter).every((value) => value === undefined)) {
      return
    }
    const named = (message: unknown) => {
      const name = (message as { name?: string } | null)?.name
      return !!name && filter.names!.includes(name)
    }
    for (const [id, row] of this.#outbox) {
      if (
        (filter.groupId !== undefined && row.groupId !== filter.groupId) ||
        (filter.runId !== undefined && row.runId !== filter.runId) ||
        (filter.stepId !== undefined && row.stepId !== filter.stepId) ||
        (filter.attempt !== undefined && row.attempt !== filter.attempt)
      ) {
        continue
      }
      const kept = filter.names
        ? row.messages.filter((message) => !named(message))
        : []
      if (!kept.length) {
        this.#outbox.delete(id)
      } else if (kept.length < row.messages.length) {
        row.messages = kept
        row.updatedAt = this.#clock.now()
      }
    }
  }

  async markOutboxReady(groupId: string) {
    this.#readyGroup(groupId)
  }

  #readyGroup(groupId: string) {
    const now = this.#clock.now()
    for (const row of this.#outbox.values()) {
      if (row.groupId === groupId && row.status === "staged") {
        row.status = "ready"
        row.updatedAt = now
      }
    }
  }

  async claimOutbox(
    owner: string,
    limit: number,
    claimMs: number,
    groupId?: string
  ) {
    return this.#claimRows(owner, limit, claimMs, groupId)
  }

  #claimRows(owner: string, limit: number, claimMs: number, groupId?: string) {
    const now = this.#clock.now()
    const claimed = [...this.#outbox.values()]
      .filter(
        (row) =>
          row.status === "ready" &&
          (groupId === undefined || row.groupId === groupId) &&
          (row.claimedUntil === null || row.claimedUntil < now)
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, limit)
    for (const row of claimed) {
      row.claimedBy = owner
      row.claimedUntil = now + claimMs
      row.updatedAt = now
    }
    return claimed.map((row) => this.#exportOutboxRow(row))
  }

  async deleteOutboxIds(ids: string[], owner: string) {
    for (const id of ids) {
      if (this.#outbox.get(id)?.claimedBy === owner) {
        this.#outbox.delete(id)
      }
    }
  }

  async deferOutbox(ids: string[], owner: string, delayMs: number) {
    const until = this.#clock.now() + delayMs
    for (const id of ids) {
      const row = this.#outbox.get(id)
      if (row?.claimedBy === owner) {
        row.claimedUntil = until
        row.updatedAt = this.#clock.now()
      }
    }
  }

  async failOutbox(
    failures: OutboxFailure[],
    owner: string,
    policy: OutboxRetryPolicy
  ): Promise<DeadOutboxRow[]> {
    const now = this.#clock.now()
    const dead: DeadOutboxRow[] = []
    for (const { id, error } of new Map(
      failures.map((f) => [f.id, f])
    ).values()) {
      const row = this.#outbox.get(id)
      if (!row || row.claimedBy !== owner || row.status !== "ready") {
        continue
      }
      const previous = row.attempts
      row.attempts = previous + 1
      row.lastError = cloneValue(error ?? null)
      row.updatedAt = now
      if (row.attempts >= policy.maxAttempts) {
        row.status = "dead"
        row.claimedBy = null
        row.claimedUntil = null
        dead.push({
          ...this.#exportOutboxRow(row),
          attempts: row.attempts,
          lastError: cloneValue(row.lastError),
        })
        continue
      }
      row.claimedUntil = now + retryDelayMs(policy, previous)
    }
    return dead
  }

  /**
   * Every run with its steps and lease, and every timer, for tests that check
   * what the store holds.
   */
  inspect() {
    return {
      now: this.#clock.now(),
      runs: [...this.#runs.values()].map((stored) => ({
        ...this.#export(stored, true),
        lease: stored.lease
          ? { owner: stored.lease.owner, expiresAt: stored.lease.expiresAt }
          : null,
      })),
      timers: [...this.#timers.values()].map((timer) => ({
        ...this.#exportTimer(timer),
        claimedBy: timer.claimedBy,
      })),
    }
  }

  #exportOutboxRow(row: StoredOutboxRow): OutboxRow {
    return cloneValue({
      id: row.id,
      groupId: row.groupId,
      runId: row.runId,
      stepId: row.stepId,
      attempt: row.attempt,
      messages: row.messages,
    })
  }

  #newRunRecord({ timeoutMs, ...newRun }: NewRun, now: Date) {
    return {
      ...cloneValue(newRun),
      rootRunId: newRun.rootRunId ?? null,
      parentStepAttempt: newRun.parentStepAttempt ?? null,
      completesParentStep: !!newRun.completesParentStep,
      deadlineAt: timeoutMs ? new Date(now.getTime() + timeoutMs) : null,
    }
  }

  #deleteRun(runId: string) {
    for (const stepId of this.#runs.get(runId)?.steps.keys() ?? []) {
      this.#stepWrittenAt.delete(`${runId}:${stepId}`)
    }
    this.#deleteRunTimers(runId)
    this.#runs.delete(runId)
  }

  #writeTimers(timers: NewTimer[], now = this.#clock.now()): number[] {
    return timers.map(({ delayMs, ...timer }) => {
      const existing = this.#timers.get(timer.id)
      const dueAt = new Date(now + delayMs)
      const stored: StoredTimer = {
        ...timer,
        dueAt:
          existing && !existing.claimedBy && existing.dueAt < dueAt
            ? existing.dueAt
            : dueAt,
        generation: (existing?.generation ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        claimedBy: null,
        claimedUntil: null,
      }
      this.#timers.set(timer.id, stored)
      return stored.generation
    })
  }

  #exportTimer(timer: StoredTimer): TimerRecord {
    return {
      id: timer.id,
      kind: timer.kind,
      runId: timer.runId,
      stepId: timer.stepId ?? null,
      attempt: timer.attempt ?? null,
      workflowId: timer.workflowId,
      definitionHash: timer.definitionHash,
      dueAt: new Date(timer.dueAt),
      generation: timer.generation,
    }
  }

  #exportSchedule(schedule: StoredSchedule): ScheduleRecord {
    return {
      workflowId: schedule.workflowId,
      cron: schedule.cron,
      intervalMs: schedule.intervalMs,
      concurrency: schedule.concurrency,
      numberOfExecutions: schedule.numberOfExecutions,
      definitionHash: schedule.definitionHash,
      remaining: schedule.remaining,
      nextFireAt: schedule.nextFireAt,
      lastTransactionId: schedule.lastTransactionId,
      lastSeenAt: schedule.lastSeenAt,
    }
  }

  #latest(workflowId: string, transactionId: string): StoredRun | undefined {
    let latest: StoredRun | undefined
    for (const stored of this.#runs.values()) {
      const { run } = stored
      if (
        run.workflowId !== workflowId ||
        run.transactionId !== transactionId
      ) {
        continue
      }
      if (!isFinalRunStatus(run.status)) {
        return stored
      }
      if (!latest || run.createdAt >= latest.run.createdAt) {
        latest = stored
      }
    }
    return latest
  }

  #applyChanges(stored: StoredRun, changes: RunChanges) {
    const now = new Date(this.#clock.now())
    const run = stored.run

    if (changes.status) {
      run.status = changes.status
    }
    if ("result" in changes) {
      run.result = cloneValue(changes.result)
    }
    if (changes.errors) {
      run.errors = cloneValue(changes.errors)
    }
    if (changes.flags) {
      run.flags = cloneValue(changes.flags)
    }
    if (changes.memo) {
      run.memo = { ...run.memo, ...cloneValue(changes.memo) }
    }
    if (changes.context) {
      run.context = cloneValue(changes.context)
    }
    if (changes.cancelRequestedAt !== undefined) {
      run.cancelRequestedAt = changes.cancelRequestedAt
    }
    if (changes.finished) {
      run.finishedAt = now
      const retention = run.retentionMs || changes.retainForMs
      run.retainUntil = retention ? new Date(now.getTime() + retention) : null
    }
    for (const step of changes.steps ?? []) {
      const existing = stored.steps.get(step.stepId)
      const next = cloneValue(step)
      if (existing && next.owner && next.attempt <= existing.attempt) {
        next.owner = existing.owner ?? null
      }
      if (
        existing &&
        hasOutput(existing) &&
        !hasOutput(next) &&
        next.attempt === existing.attempt
      ) {
        next.output = existing.output
        next.compensateInput = existing.compensateInput
      }
      stored.steps.set(step.stepId, next)
      this.#stepWrittenAt.set(`${run.id}:${step.stepId}`, now.getTime())
    }
    if (changesRun(changes)) {
      run.updatedAt = now
    }
  }

  #export(stored: StoredRun, withSteps: boolean): RunRecord {
    const run = cloneValue(stored.run)
    if (withSteps) {
      run.steps = [...stored.steps.values()].map((step) => cloneValue(step))
    }
    return run
  }
}

function hasOutput(step: StepRecord) {
  return "output" in step || "compensateInput" in step
}
