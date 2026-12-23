import {
  Durability,
  RunStatus,
  StepAction,
  StepError,
  StepStatus,
} from "../definition/types"

export interface RunError {
  stepId: string
  action: StepAction
  error: StepError
}

export interface RunFlags {
  hasFailedSteps?: boolean
  hasSkippedSteps?: boolean
  hasSkippedOnFailureSteps?: boolean
  timedOut?: boolean
  /**
   * Set when a `summary` run was interrupted by a crash before finishing.
   * Idempotent starts ignore interrupted runs so retries can run again.
   */
  interrupted?: boolean
  /**
   * Set when a resumed run hit a definition mismatch and must end `failed`
   * after compensating the steps that still exist.
   */
  definitionMismatch?: boolean
  /**
   * Completed compensation attempts per step id, persisted across parked
   * compensation retry delays.
   */
  compensationAttempts?: Record<string, number>
  /**
   * Attempts per step id that were cut short because the instance running
   * them stopped. A step that keeps stopping its instance is not re-run
   * forever.
   */
  interruptions?: Record<string, number>
}

export type TimerKind = "resume" | "retry" | "step_timeout" | "run_timeout"

/**
 * Durable work that is due at a time: continue a run, retry a step, or time
 * out a step or a run. Ids are deterministic, so writing the same timer twice
 * keeps one row.
 */
export interface TimerRecord {
  id: string
  kind: TimerKind
  runId: string
  stepId?: string | null
  attempt?: number | null
  workflowId: string
  definitionHash: string
  dueAt: Date
  /**
   * Increases every time the timer is written again, so a handler that read
   * an older version cannot delete the newer one.
   */
  generation?: number
}

/**
 * A timer to write. The store sets its due time from its own clock, so the
 * instances' clocks do not matter.
 */
export type NewTimer = Omit<TimerRecord, "generation" | "dueAt"> & {
  delayMs: number
}

export interface ScheduleSpec {
  workflowId: string
  cron?: string | null
  intervalMs?: number | null
  concurrency: "allow" | "forbid"
  numberOfExecutions?: number | null
  definitionHash: string
}

export interface ScheduleRecord extends ScheduleSpec {
  remaining: number | null
  nextFireAt: Date | null
  lastTransactionId: string | null
  lastSeenAt: Date
}

export interface ClaimedSchedule {
  schedule: ScheduleRecord
  /**
   * The database clock when the schedule was claimed.
   */
  now: Date
}

export interface OutboxRow {
  id: string
  groupId: string
  runId: string
  stepId?: string | null
  attempt?: number | null
  /**
   * Published in this order. The outbox puts what one step attempt stages
   * between commits in one row, so a row is written, claimed, retried and
   * deleted as one.
   */
  messages: unknown[]
}

export interface OutboxFilter {
  groupId?: string
  runId?: string
  stepId?: string
  attempt?: number
  /**
   * Deletes only the messages whose `name` is one of these, and rows left
   * without messages.
   */
  names?: string[]
}

export interface OutboxFailure {
  id: string
  /**
   * Stored as the message's last error. Must be JSON serializable.
   */
  error: unknown
}

export interface OutboxRetryPolicy {
  /**
   * The delay after the first failed attempt. It doubles with every attempt.
   */
  baseDelayMs: number
  maxDelayMs: number
  /**
   * Failed attempts after which a message is dead.
   */
  maxAttempts: number
}

export const DEFAULT_DEAD_OUTBOX_RETENTION_MS = 30 * 24 * 60 * 60_000

/**
 * A message that failed to publish too many times. Dead messages are never
 * claimed again; they are kept for inspection until the retention sweep.
 */
export interface DeadOutboxRow extends OutboxRow {
  attempts: number
  lastError: unknown
}

/**
 * Messages staged by runs, published when their group is released. Ids sort
 * in insertion order.
 */
export interface OutboxStore {
  stageOutbox(rows: OutboxRow[]): Promise<void>
  deleteOutbox(filter: OutboxFilter): Promise<void>
  /**
   * Makes the group's staged messages claimable.
   */
  markOutboxReady(groupId: string): Promise<void>
  /**
   * Claims ready messages, oldest first, optionally of one group. Messages
   * whose claim or backoff is still running, and dead messages, are skipped.
   */
  claimOutbox(
    owner: string,
    limit: number,
    claimMs: number,
    groupId?: string
  ): Promise<OutboxRow[]>
  /**
   * Deletes published messages that are still claimed by the owner.
   */
  deleteOutboxIds(ids: string[], owner: string): Promise<void>
  /**
   * Keeps messages the owner claimed, but did not try to publish, claimed for
   * the delay, so they are retried later. Does not count as an attempt.
   */
  deferOutbox(ids: string[], owner: string, delayMs: number): Promise<void>
  /**
   * Records a failed publish of messages the owner still claims: increments
   * their attempts, stores the error and keeps them claimed for
   * `baseDelayMs * 2^(attempts - 1)`, capped at `maxDelayMs`. Messages that
   * reach `maxAttempts` become dead and are returned, only by the call that
   * made them dead.
   */
  failOutbox(
    failures: OutboxFailure[],
    owner: string,
    policy: OutboxRetryPolicy
  ): Promise<DeadOutboxRow[]>
}

export interface WorkerInfo {
  id: string
  mode: string
}

/**
 * An attempt of a step whose handler runs in the background.
 */
export interface OwnedStepRef {
  runId: string
  stepId: string
  attempt: number
}

export interface StepRecord {
  stepId: string
  status: StepStatus
  attempt: number
  output?: unknown
  compensateInput?: unknown
  error?: StepError | null
  skipReason?: "condition" | "failure" | null
  /**
   * Set when a failure was reported from outside and the executor has not yet
   * applied the step's failure policy.
   */
  pendingFailure?: { permanent: boolean } | null
  startedAt?: Date | null
  finishedAt?: Date | null
  /**
   * The instance running the step's handler in the background, while the step
   * waits. Cleared once the handler returns.
   */
  owner?: string | null
}

export interface RunRecord {
  id: string
  workflowId: string
  transactionId: string
  status: RunStatus
  durability: Durability
  definitionHash: string
  input: unknown
  context: Record<string, unknown>
  metadata: Record<string, unknown>
  result?: unknown
  errors: RunError[]
  flags: RunFlags
  /**
   * Values derived during the run, such as transforms and `when` conditions,
   * kept so a resumed run uses the values it used before.
   */
  memo?: Record<string, unknown> | null
  parentRunId?: string | null
  parentStepId?: string | null
  /**
   * The run at the top of a child's tree of parent runs. Null for a run
   * started without a parent.
   */
  rootRunId?: string | null
  /**
   * The attempt of the parent's step that started this child.
   */
  parentStepAttempt?: number | null
  /**
   * Whether this child completes its parent's step with its final commit.
   */
  completesParentStep?: boolean
  idempotent: boolean
  retentionMs?: number | null
  cancelRequestedAt?: Date | null
  deadlineAt?: Date | null
  retainUntil?: Date | null
  createdAt: Date
  updatedAt: Date
  finishedAt?: Date | null
  steps?: StepRecord[]
}

export type NewRun = Omit<
  RunRecord,
  | "createdAt"
  | "updatedAt"
  | "finishedAt"
  | "retainUntil"
  | "steps"
  | "deadlineAt"
> & {
  /**
   * The store sets the run's deadline this long after its own clock's now.
   */
  timeoutMs?: number | null
}

export interface IdPolicy {
  /**
   * When false, no uniqueness check is made on the transaction id.
   */
  unique: boolean
  /**
   * When true, a finished run with the same transaction id is returned instead
   * of starting a new one.
   */
  idempotent: boolean
}

export type CreateRunResult =
  | { kind: "created"; run: RunRecord; lease: Lease | null }
  | { kind: "running"; run: RunRecord }
  | { kind: "finished"; run: RunRecord }

export interface Lease {
  runId: string
  owner: string
  token: string
}

export type AcquireLeaseResult =
  /**
   * `now` is the store's clock when the lease was taken, to compare the
   * run's deadline with.
   */
  | {
      ok: true
      lease: Lease
      now: Date
      /**
       * With `load`, the run as the lease was taken, with its steps, or null
       * when it was deleted.
       */
      run?: RunRecord | null
    }
  | {
      ok: false
      /**
       * `missing` when the run does not exist, `held` when another lease on
       * it is still valid.
       */
      reason: "missing" | "held"
    }

export interface LeaseRequest {
  owner: string
  ttlMs: number
}

export interface RunChanges {
  status?: RunStatus
  result?: unknown
  errors?: RunError[]
  /**
   * Replaces the run's flags.
   */
  flags?: RunFlags
  /**
   * Entries added to the run's memo. Existing entries are kept.
   */
  memo?: Record<string, unknown>
  context?: Record<string, unknown>
  cancelRequestedAt?: Date | null
  finished?: boolean
  steps?: StepRecord[]
  /**
   * Gives up the lease in the same write.
   */
  releaseLease?: boolean
  /**
   * Timers written with the change.
   */
  timers?: NewTimer[]
  /**
   * Timer ids deleted with the change.
   */
  deleteTimers?: string[]
  /**
   * Deleted with the change if it still has this generation, like
   * `completeTimer`. A timer the change also deletes or writes is left to
   * that.
   */
  completeTimer?: { id: string; generation: number }
  /**
   * Deletes every timer of the run with the change. A change to `succeeded`
   * keeps the resume timer of a cancel requested before it, so the run is
   * cancelled.
   */
  deleteRunTimers?: boolean
  /**
   * Outbox changes written with the change. Messages staged by the run's
   * steps are written with the commit that records those steps. A run's final
   * commit publishes its group, or drops it, and can claim the group's
   * messages for the instance that publishes them.
   */
  outbox?: {
    stage?: OutboxRow[]
    /**
     * Deletes the committing run's messages of a step, or of one attempt of
     * it, or all of them when `stepId` is left out. Messages in `stage` that
     * match are not written, and matching messages are not made ready or
     * claimed by the same commit.
     */
    drop?: OutboxDrop[]
    readyGroup?: string
    discardGroup?: string
    /**
     * Claims the ready group's messages, returned in the commit's result.
     */
    claim?: { owner: string; claimMs: number }
  }
  /**
   * Keeps a finished run with no `retentionMs` for this long before it
   * expires, so callers awaiting `handle.wait()` on another instance can
   * still read its outcome. A retention of 0 counts as none: a finished run
   * without one is kept until something deletes it.
   */
  retainForMs?: number
  /**
   * Completes the parent's waiting step with this run's outcome, and writes
   * the parent a resume timer due now, in the same write. Nothing changes on
   * the parent if the step is not waiting.
   */
  completeParent?: {
    runId: string
    stepId: string
    outcome: StepOutcome
    /**
     * The attempt that started the run. A later attempt that started no run
     * of its own waits on this one, so the step is completed on that attempt
     * too; otherwise only on this one.
     */
    attempt?: number
  }
  /**
   * Deletes the run, its steps and its timers in the same write. Used for
   * finished runs that are not retained. Its outbox messages are kept: staged
   * ones may belong to a group a root run releases later, and are swept by
   * `deleteOrphans` once stale.
   */
  delete?: boolean
}

export interface OutboxDrop {
  stepId?: string
  attempt?: number
}

/**
 * Whether a message of the committing run matches one of the drops.
 */
export function isDropped(
  row: Pick<OutboxRow, "stepId" | "attempt">,
  drops: OutboxDrop[] | undefined
): boolean {
  return !!drops?.some(
    (drop) =>
      (drop.stepId === undefined || drop.stepId === row.stepId) &&
      (drop.attempt === undefined || drop.attempt === row.attempt)
  )
}

export interface CommitResult {
  cancelRequested: boolean
  /**
   * Set when the commit had `completeParent`.
   */
  parentCompletion?: CompletionResult
  /**
   * The messages claimed with `outbox.claim`, oldest first.
   */
  claimedOutbox?: OutboxRow[]
}

export type StepOutcome =
  | { kind: "output"; output: unknown; compensateInput: unknown }
  | { kind: "skip" }
  | {
      kind: "failure"
      error: StepError
      permanent: boolean
      timedOut?: boolean
    }

/**
 * Conditions a completion on the step's current attempt or owner.
 */
export interface CompletionExpectation {
  attempt?: number
  owner?: string
}

export interface StepRetryOptions {
  deleteTimers?: string[]
}

export interface CompletionResult {
  ok: boolean
  status?: StepStatus
  /**
   * The generation of the timer written with the completion.
   */
  timerGeneration?: number
}

export interface RunFilter {
  ids?: string[]
  workflowId?: string | string[]
  transactionId?: string | string[]
  status?: RunStatus[]
  statusNot?: RunStatus[]
  parentRunId?: string
  /**
   * Case-insensitive match on workflow id or transaction id.
   */
  q?: string
  createdAfter?: Date
  createdBefore?: Date
}

export type RunOrderField = "created_at" | "updated_at"

export interface Page {
  limit?: number
  offset?: number
  /**
   * The column runs are sorted by, then by id. Defaults to `created_at`.
   */
  orderBy?: RunOrderField
  /**
   * Defaults to `desc`.
   */
  order?: "asc" | "desc"
  withSteps?: boolean
}

export interface TriggerScheduleInput {
  workflowId: string
  owner: string
  nextFireAt: Date | null
  /**
   * The run to create, with its lease and timers, in the same write as
   * advancing the schedule, unless `forbidIfActive` and the previous run is
   * still active.
   */
  fire: {
    run: NewRun
    lease: LeaseRequest
    timers?: NewTimer[]
    forbidIfActive: boolean
  }
}

export type TriggerScheduleResult =
  | { kind: "lost" }
  | { kind: "skipped"; reason: "active" }
  | { kind: "created"; run: RunRecord; lease: Lease | null }
  | { kind: "duplicate" }

export interface ClaimTimerOptions {
  claimMs: number
  mismatchGraceMs: number
  loadable?: string[]
  ownerTimeoutMs?: number
}

export interface Store extends OutboxStore {
  createRun(
    run: NewRun,
    policy: IdPolicy,
    lease?: LeaseRequest,
    timers?: NewTimer[]
  ): Promise<CreateRunResult>
  loadRun(runId: string, opts?: { steps?: boolean }): Promise<RunRecord | null>
  /**
   * The newest run for the transaction id, preferring one that is not final.
   */
  findRun(
    workflowId: string,
    transactionId: string,
    opts?: { steps?: boolean }
  ): Promise<RunRecord | null>
  /**
   * Fails with `LeaseLostError` when the lease token no longer matches.
   */
  commit(lease: Lease, changes: RunChanges): Promise<CommitResult>
  /**
   * Conditional on the step being `waiting`. Needs no lease.
   */
  completeWaitingStep(
    runId: string,
    stepId: string,
    outcome: StepOutcome,
    timer?: NewTimer,
    expect?: CompletionExpectation
  ): Promise<CompletionResult>
  /**
   * Conditional on the step being `waiting` or `retry_scheduled`. Moves it
   * back to `pending` and deletes `deleteTimers` in the same write. Needs no
   * lease.
   */
  requestStepRetry(
    runId: string,
    stepId: string,
    timer?: NewTimer,
    opts?: StepRetryOptions
  ): Promise<CompletionResult>
  /**
   * Needs no lease.
   */
  requestCancel(runId: string, timer?: NewTimer): Promise<void>
  /**
   * Conditional on the run being `failed` with `compensation_failed` steps.
   * Moves those steps and the run back to `compensating`, clears
   * `flags.compensationAttempts` and writes the timer, in one write. Returns
   * false and changes nothing otherwise. Needs no lease.
   */
  requestCompensationRetry(runId: string, timer?: NewTimer): Promise<boolean>
  /**
   * A lease is held until its `lease_expires_at` passes (renewed per active
   * run during heartbeats). With `force`, takes the lease even if another
   * owner holds it.
   */
  acquireLease(
    runId: string,
    owner: string,
    ttlMs: number,
    opts?: { force?: boolean; load?: boolean }
  ): Promise<AcquireLeaseResult>
  releaseLease(lease: Lease): Promise<void>
  /**
   * Releases every lease the owner holds. Returns the run ids.
   */
  releaseLeasesOf(owner: string): Promise<string[]>
  /**
   * Lists runs. The total is exact up to 10,001 rows and then capped, so an
   * unfiltered admin page does not count the whole table.
   */
  queryRuns(filter: RunFilter, page?: Page): Promise<[RunRecord[], number]>
  /**
   * Deletes finished runs whose retention passed by the store's clock, with
   * their steps and timers, in batches. Outbox messages are left to
   * `deleteOrphans`, as with a deleting commit. `maxBatches` stops after that
   * many batches so a retention tick cannot delete without bound. Returns the
   * number of runs deleted.
   */
  deleteExpired(opts?: {
    batchSize?: number
    maxBatches?: number
  }): Promise<number>
  /**
   * Deletes, up to the limit each: timers whose run no longer exists, staged
   * messages older than `outboxStaleMs` whose group has no message of an
   * existing run left, and dead messages that died more than
   * `deadOutboxRetentionMs` ago (30 days by default). Returns the number of
   * rows deleted.
   */
  deleteOrphans(opts: {
    limit: number
    outboxStaleMs: number
    deadOutboxRetentionMs?: number
  }): Promise<number>

  /**
   * The store's clock. All due times are compared against it.
   */
  now(): Promise<Date>
  /**
   * Writes timers. A timer that exists gets the earlier due time, a new
   * generation, and loses its claim. A claimed timer is already being acted
   * on, so it takes the new due time instead. With `onlyEarlier`, a timer that
   * exists is left as it is unless the new due time is earlier.
   */
  scheduleTimers(
    timers: NewTimer[],
    opts?: { onlyEarlier?: boolean }
  ): Promise<void>
  /**
   * When the next timer of the given workflows is due. Stores for which
   * asking is free, such as the memory store, implement it so the dispatcher
   * sleeps until then instead of polling.
   */
  nextTimerDueAt?(workflowIds?: string[]): Promise<Date | null>
  /**
   * When `claimDueTimers` or `claimDueSchedules`, called with the same
   * workflows, could next claim something: a timer once it is due, its claim
   * lapsed and, for a definition the caller does not know, its grace passed.
   * Unlike `nextTimerDueAt`, asking costs a query: a quiet engine
   * (`EngineConfig.quietWhenIdle`) asks once per dispatcher pass, which has
   * just used the store, so it sleeps until then instead of polling.
   */
  nextWorkDueAt?(due: {
    known: Array<{ workflowId: string; hash: string }>
    loadable: string[]
    mismatchGraceMs: number
    scheduledWorkflowIds: string[]
  }): Promise<Date | null>
  /**
   * Calls `listener` whenever the store sends a statement to its database,
   * so a quiet engine runs its maintenance while the database is in use.
   * Returns a function that stops it. Stores without a database leave it out.
   */
  onActivity?(listener: () => void): () => void
  /**
   * Claims due timers for a while. Only timers of workflows whose definition
   * the caller knows are claimed, unless the timer is older than
   * `mismatchGraceMs`, and timers of the `loadable` workflows, which the
   * caller can load, whatever their definition. With `ownerTimeoutMs`, a
   * claim also lapses once its owner, a worker that heartbeats, has not
   * heartbeated for that long.
   */
  claimDueTimers(
    owner: string,
    limit: number,
    known: Array<{ workflowId: string; hash: string }>,
    opts: ClaimTimerOptions
  ): Promise<TimerRecord[]>
  /**
   * Deletes the timer if it still has this generation.
   */
  completeTimer(id: string, generation: number): Promise<boolean>
  /**
   * Gives a claimed timer back, due again after the delay.
   */
  deferTimer(id: string, generation: number, delayMs: number): Promise<void>

  upsertSchedule(spec: ScheduleSpec, nextFireAt: Date | null): Promise<void>
  removeSchedule(workflowId: string): Promise<void>
  /**
   * Every stored schedule, ordered by workflow id.
   */
  listSchedules(): Promise<ScheduleRecord[]>
  claimDueSchedules(
    owner: string,
    limit: number,
    workflowIds: string[],
    claimMs: number
  ): Promise<ClaimedSchedule[]>
  /**
   * Atomically advances a claimed schedule and, when concurrency permits,
   * creates the run and its lease in the same write.
   */
  triggerSchedule(input: TriggerScheduleInput): Promise<TriggerScheduleResult>
  touchSchedules(workflowIds: string[]): Promise<void>
  deleteStaleSchedules(olderThan: Date): Promise<number>

  /**
   * Records that the worker is alive and renews leases for the given active
   * runs owned by this worker. Returns the id of the live worker, one that
   * heartbeated within `liveMs` and is not a server, that reaps for all of
   * them: the one with the lowest id.
   */
  heartbeat(
    worker: WorkerInfo,
    opts: { liveMs: number; renewRunIds?: string[]; leaseTtlMs?: number }
  ): Promise<{ reaper: string | null }>
  removeWorker(workerId: string): Promise<void>
  /**
   * Sets every worker's heartbeat to now, so none is taken for dead after
   * the database was restored from a snapshot.
   */
  refreshWorkerHeartbeats(): Promise<void>
  /**
   * Deletes workers whose last heartbeat is before the cutoff.
   */
  deleteStaleWorkers(heartbeatCutoff: Date): Promise<number>
  /**
   * Gives up to `limit` runs that are running or compensating with an expired
   * or no lease, and no resume timer, a resume timer due now, longest expired
   * first. A lease has expired once its owner stopped renewing it. Each run is claimed by one caller, so
   * concurrent reapers schedule different runs. Returns their ids.
   *
   * With `cancel`, a running run whose lease expired is also asked to cancel
   * (as `requestCancel` does), in the same write. Runs with no lease and
   * compensating runs are only resumed.
   */
  scheduleExpiredLeaseResumes(
    limit: number,
    opts?: { cancel?: boolean }
  ): Promise<string[]>
  /**
   * Looks at up to `limit` waiting runs whose id sorts after `after`, in id
   * order, and gives a resume timer due now to each one that nothing will
   * continue: its lease expired or it has none, it has no resume or retry
   * timer, and it has a `running` step or no step that waits for something
   * outside (`waiting` or `retry_scheduled`). Returns their ids, and the last
   * id looked at, or null once there are no more waiting runs.
   */
  scheduleStrandedResumes(
    after: string | null,
    limit: number
  ): Promise<{ runIds: string[]; last: string | null }>
  /**
   * Moves waiting steps whose background handler ran on an instance that
   * stopped heartbeating to `running`, an interrupted attempt that the run's
   * next executor re-runs or fails, and clears the owner of such compensating
   * steps, whose compensation waits for their handler. Gives their runs a
   * resume timer due now in the same write. A resume timer that is already due earlier is
   * left as it is. Returns their run ids.
   */
  recoverOrphanedSteps(heartbeatCutoff: Date): Promise<string[]>
  /**
   * Does what `recoverOrphanedSteps` does for the waiting steps `owner` holds
   * but is not running a handler for, such as one whose start was written but
   * reported as failed. `running` lists the attempts whose handlers the owner
   * runs; steps written in the last `minAgeMs` are left alone, since their
   * handlers may be starting. Returns their run ids.
   */
  recoverUnstartedSteps(
    owner: string,
    running: OwnedStepRef[],
    minAgeMs: number
  ): Promise<string[]>
  /**
   * Clears the owner of a waiting step whose handler returned without an
   * outcome, so recovery never re-runs it, or of a compensating step whose
   * handler returned, so its compensation can run. For a compensating step it
   * writes the run's resume timer in the same write and returns true, and
   * stores `output`, what the handler returned, unless the step has one.
   */
  clearStepOwner(
    runId: string,
    stepId: string,
    attempt: number,
    output?: { output: unknown; compensateInput: unknown }
  ): Promise<boolean>
}

/**
 * Whether a commit changes the run itself, not only its steps, timers or
 * messages. Only such a commit moves the run's `updatedAt`.
 */
export function changesRun(changes: RunChanges) {
  return (
    changes.status !== undefined ||
    "result" in changes ||
    !!changes.errors ||
    !!changes.flags ||
    !!changes.memo ||
    !!changes.context ||
    changes.cancelRequestedAt !== undefined ||
    !!changes.finished ||
    !!changes.releaseLease ||
    (changes.retainForMs !== null && changes.retainForMs !== undefined)
  )
}
