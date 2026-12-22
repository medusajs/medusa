import { ulid } from "ulid"
import { CompiledWorkflow } from "../definition/compile"
import { WorkflowRegistry } from "../definition/registry"
import { durabilityFor } from "../definition/run-options"
import { Durability, RunStatus, WorkflowDefinition } from "../definition/types"
import {
  CancelNotAllowedError,
  CompensationNotFailedError,
  EngineStoppedError,
  RunInterruptedError,
  StepNotFoundError,
  StepNotWaitingError,
  TransactionAlreadyStartedError,
  WorkflowNotRegisteredError,
  RunNotFoundError,
} from "../errors"
import { RunEvent, RunEventEmitter, RunEventListener } from "../events/emitter"
import { PeriodicTasks } from "../recovery/periodic"
import {
  engineTasks,
  ownerTimeoutMs,
  STALE_SCHEDULE_MS,
} from "../recovery/tasks"
import { AsyncAttempts } from "../runtime/async-attempts"
import { ChildRuns } from "../runtime/child-runs"
import { Clock, sleep, systemClock, waitAtMost } from "../runtime/clock"
import { Executor, ExecutorRuntime } from "../runtime/executor"
import { EngineExtension } from "../runtime/middleware"
import { RunState } from "../runtime/run-state"
import { currentScope, outsideScope, RunScope } from "../runtime/scope"
import {
  backgroundOutcome,
  InvokeOutcome,
  unstorableOutput,
} from "../runtime/step-invoker"
import { isFinalRunStatus } from "../runtime/transitions"
import { Dispatcher } from "../scheduling/dispatcher"
import {
  fireSchedule,
  FireScheduleDeps,
  scheduledWorkflowIds,
  upsertSchedule,
} from "../scheduling/schedules"
import { resumeTimer, runTimeoutTimer, timerId } from "../scheduling/timers"
import { serializeError } from "../serialization/serializer"
import { NotifierMessage } from "../signals/notifier"
import { MemoryStore } from "../store/memory/memory-store"
import {
  AcquireLeaseResult,
  CompletionResult,
  Lease,
  NewRun,
  NewTimer,
  Page,
  RunFilter,
  RunRecord,
  StepOutcome,
  Store,
} from "../store/store"
import { RunHandles } from "./handles"
import { handleTimer, TimerHandlerDeps } from "./timer-handler"
import {
  ContinueOptions,
  ContinueResult,
  EngineConfig,
  EngineLogger,
  InstanceMode,
  RunHandle,
  RunTarget,
  StartOptions,
  StepTarget,
  WorkflowLoader,
} from "./types"

// Children are kept for their parent's compensation unless they set their own
// retention.
const CHILD_RETENTION_MS = 24 * 60 * 60 * 1000
const DEFAULT_EPHEMERAL_RETENTION_MS = 60_000
const DEFAULT_MAX_STEP_OUTPUT_BYTES = 16 * 1024 * 1024
const DEFAULT_LEASE_TTL_MS = 24 * 60 * 60 * 1000
const DEFAULT_POLL_INTERVAL_MS = 1_000
const DEFAULT_MAX_CONCURRENT_RUNS = 50
const DEFAULT_TIMER_CLAIM_MS = 30_000
const DEFAULT_DEFINITION_GRACE_MS = 5 * 60_000
const CONTINUE_ABANDONED_DELAYS_MS = [250, 1_000, 4_000]
// With a notifier, polling only catches wake-ups that were lost.
const NOTIFIED_POLL_INTERVAL_MS = 30_000
// A quiet engine polls as usual for this long after its last work.
const RECENT_WORK_MS = 60_000
// How long the worker that claimed a wake keeps other workers from claiming it.
const WAKE_LOCK_MS = 100
// How long after a run's deadline its timeout takes the run over from a lease
// holder that does not respond.
const RUN_TIMEOUT_TAKEOVER_MS = 5 * 60_000
// Step progress stays on the instance that runs it. Other instances only need
// to know that a run finished or that an async step is waiting.
const PUBLISHED_EVENTS = new Set<RunEvent["name"]>([
  "runFinished",
  "stepWaiting",
])
const DEFAULT_RECOVERY = {
  heartbeatIntervalMs: 5_000,
  leaseTtlMs: 30_000,
  reaperIntervalMs: 10_000,
}

export function createEngine(config: EngineConfig = {}): Engine {
  return new Engine(config)
}

export class Engine {
  readonly engineId = ulid()
  readonly instanceId: string
  readonly mode: InstanceMode
  readonly store: Store
  readonly registry = new WorkflowRegistry()

  #config: EngineConfig
  #workflowLoader: WorkflowLoader | undefined
  #clock: Clock
  #leaseTtlMs: number
  #recovery: typeof DEFAULT_RECOVERY | undefined
  #extensions: EngineExtension[] = []
  #logger: EngineLogger
  #emitter = new RunEventEmitter((message, error) =>
    this.#logger.error(message, error)
  )
  #active = new Map<string, Executor>()
  #asyncAttempts = new AsyncAttempts()
  #childRuns: ChildRuns
  #handles: RunHandles
  #locals = new Map<string, Record<string, unknown>>()
  #drained = new Set<() => void>()
  #runtime: ExecutorRuntime
  #dispatcher: Dispatcher | undefined
  #periodic: PeriodicTasks
  #unsubscribe: (() => Promise<void> | void) | undefined
  #stopConnectionWatch: (() => void) | undefined
  #lastWorkAt: number | undefined
  /**
   * The current subscription attempt. One that resolves after it was replaced
   * or stopped unsubscribes at once.
   */
  #subscription: object | undefined
  #booted: Promise<void> | undefined
  #stopping = false

  constructor(config: EngineConfig = {}) {
    this.#config = config
    this.#clock = config.clock ?? systemClock
    this.store = config.store ?? new MemoryStore({ clock: this.#clock })
    this.instanceId = config.instanceId ?? `wf_instance_${ulid()}`
    this.mode = config.mode ?? "shared"
    const recovery = config.recovery
    this.#recovery = recovery
      ? {
          heartbeatIntervalMs:
            recovery.heartbeatIntervalMs ??
            DEFAULT_RECOVERY.heartbeatIntervalMs,
          leaseTtlMs: recovery.leaseTtlMs ?? DEFAULT_RECOVERY.leaseTtlMs,
          reaperIntervalMs:
            recovery.reaperIntervalMs ?? DEFAULT_RECOVERY.reaperIntervalMs,
        }
      : undefined
    this.#leaseTtlMs = this.#recovery?.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS
    this.#logger = config.logger ?? {
      error: (message, error) => console.error(message, error),
      warn: (message) => console.warn(message),
    }
    this.#handles = new RunHandles({
      store: this.store,
      clock: this.#clock,
      pollIntervalMs: () =>
        this.#config.handlePollIntervalMs ?? this.#pollIntervalMs,
      isActive: (runId) => this.#active.has(runId),
      checkImmediately: () => this.mode === "server",
      background: (task, description) => this.#background(task, description),
    })
    this.#childRuns = new ChildRuns({
      store: this.store,
      logger: this.#logger,
      cancel: (runId) => this.cancel({ runId }),
    })
    this.#runtime = this.#createRuntime()
    config.outbox?.attach(this)
    // A store that reports no activity has no database to let go idle.
    const quiet = !!config.quietWhenIdle && !!this.store.onActivity
    this.#periodic = new PeriodicTasks(
      this.#clock,
      (message, error) => this.#logger.error(message, error),
      // Below the age at which schedules count as stale.
      quiet ? { quiet: { maxIdleMs: STALE_SCHEDULE_MS / 2 } } : {}
    )
    if (quiet) {
      this.store.onActivity!(() => this.#periodic.activity())
    }
    if (config.quietWhenIdle) {
      // Run events, this instance's and those relayed from others, mark work.
      // A dispatcher pass does not emit any, so polling cannot keep itself
      // going.
      this.#emitter.on(() => {
        const wasIdle = !this.#recentlyWorked()
        this.#lastWorkAt = this.#clock.now()
        if (wasIdle) {
          // It may be sleeping for the long idle interval.
          this.#dispatcher?.wake()
        }
      })
    }
    for (const extension of config.extensions ?? []) {
      this.use(extension)
    }
  }

  get #pollIntervalMs() {
    const { notifier, fallbackPollIntervalMs, pollIntervalMs } = this.#config
    const interval =
      notifier &&
      fallbackPollIntervalMs !== undefined &&
      (!this.#unsubscribe || notifier.connected?.() === false)
        ? fallbackPollIntervalMs
        : (pollIntervalMs ??
          (this.#unsubscribe
            ? NOTIFIED_POLL_INTERVAL_MS
            : DEFAULT_POLL_INTERVAL_MS))
    if (!this.#recentlyWorked()) {
      return interval
    }
    // The database is awake anyway, so polling as usual costs no wake-up and
    // finds sooner what other instances leave, such as a crashed one's claims.
    const notified = !!this.#unsubscribe && notifier?.connected?.() !== false
    return Math.min(
      interval,
      notified ? NOTIFIED_POLL_INTERVAL_MS : DEFAULT_POLL_INTERVAL_MS
    )
  }

  #recentlyWorked() {
    return (
      this.#lastWorkAt !== undefined &&
      this.#clock.now() - this.#lastWorkAt < RECENT_WORK_MS
    )
  }

  get #dispatches() {
    return this.mode !== "server"
  }

  register(definition: WorkflowDefinition) {
    const compiled = this.registry.register(definition)
    if (this.#booted && compiled.definition.options.schedule) {
      this.#background(
        () => upsertSchedule(this.store, compiled),
        `Failed to register the schedule of "${compiled.id}"`
      )
    }
    return compiled
  }

  unregister(workflowId: string) {
    const scheduled =
      !!this.registry.find(workflowId)?.definition.options.schedule
    this.registry.unregister(workflowId)
    if (scheduled && this.#booted) {
      this.#background(
        () => this.store.removeSchedule(workflowId),
        `Failed to remove the schedule of "${workflowId}"`
      )
    }
  }

  listRegistered() {
    return this.registry.list().map((compiled) => ({
      id: compiled.id,
      hash: compiled.hash,
      schedule: compiled.definition.options.schedule,
    }))
  }

  use(extension: EngineExtension) {
    this.#extensions.push(extension)
  }

  on(listener: RunEventListener) {
    return this.#emitter.on(listener)
  }

  /**
   * The run and step the caller is executing in, if it is inside a step.
   */
  currentScope(): RunScope | undefined {
    const scope = currentScope()
    return scope?.engineId === this.engineId ? scope : undefined
  }

  /**
   * Starts the dispatcher, heartbeats, the reaper and schedule bookkeeping.
   * Called on first use unless `autoBoot` is false.
   */
  boot(): Promise<void> {
    this.#booted ??= this.#boot().catch(async (error) => {
      // The next call boots again. A boot that starts while this one cleans
      // up keeps its handles and subscription.
      this.#booted = undefined
      this.#handles.stop()
      await this.#stopSubscription()
      throw error
    })
    return this.#booted
  }

  async #boot() {
    this.#stopping = false
    this.#handles.start()
    this.#subscribe()

    // Leases this instance id held before a restart can be taken back at once.
    const released = await this.store.releaseLeasesOf(this.instanceId)
    await this.#resumeLater(released)

    const nextFires: Date[] = []
    for (const compiled of this.registry.list()) {
      if (compiled.definition.options.schedule) {
        const next = await upsertSchedule(this.store, compiled)
        if (next) {
          nextFires.push(next)
        }
      }
    }

    if (!this.#dispatches && this.store instanceof MemoryStore) {
      this.#logger.warn(
        `WARNING: This workflow engine runs in server mode with a memory store, so no instance can dispatch its timers, retries, schedules and async steps. Use the Postgres store or another mode.`
      )
    }

    if (this.#dispatches) {
      this.#dispatcher = this.#createDispatcher()
      nextFires.forEach((at) => this.#dispatcher!.wakeAt(at))
      this.#dispatcher.start()
    }

    this.#periodic.start(
      engineTasks({
        store: this.store,
        instanceId: this.instanceId,
        mode: this.mode,
        leaseTtlMs: this.#leaseTtlMs,
        recovery: this.#recovery,
        dispatches: this.#dispatches,
        outbox: this.#config.outbox,
        scheduledWorkflowIds: () => scheduledWorkflowIds(this.registry),
        activeRunIds: () => this.#activeRunIds(),
        ownedSteps: () => this.#asyncAttempts.owned(),
        wakeWorkers: () => this.#wakeWorkers(),
        now: () => this.#clock.now(),
        logger: this.#logger,
      })
    )
  }

  /**
   * Runs this instance drives, whose leases heartbeats renew until they
   * finish or park, past their deadline too, so their compensation is not
   * taken over and run again.
   */
  #activeRunIds(): string[] {
    const ids: string[] = []
    for (const [id, executor] of this.#active) {
      if (!executor.lost) {
        ids.push(id)
      }
    }
    return ids
  }

  #createDispatcher() {
    const timerDeps: TimerHandlerDeps = {
      store: this.store,
      clock: this.#clock,
      owner: this.instanceId,
      leaseTtlMs: this.#leaseTtlMs,
      runTimeoutTakeoverMs: RUN_TIMEOUT_TAKEOVER_MS,
      registry: this.registry,
      loadWorkflow: (workflowId) => this.#loadWorkflow(workflowId),
      activeExecutor: (runId) => this.#active.get(runId),
      wakeAt: (at) => this.#dispatcher?.wakeAt(at),
      continueRun: (runId, options) => this.#continue(runId, options),
    }
    const scheduleDeps: FireScheduleDeps = {
      store: this.store,
      registry: this.registry,
      owner: this.instanceId,
      leaseTtlMs: this.#leaseTtlMs,
      wakeAt: (at) => this.#dispatcher?.wakeAt(at),
      logger: this.#logger,
      driveCreatedRun: (compiled, record, lease) =>
        this.#driveCreatedRun(compiled, record, lease),
    }
    return new Dispatcher({
      store: this.store,
      clock: this.#clock,
      owner: this.instanceId,
      pollIntervalMs: () => this.#pollIntervalMs,
      batchSize: 10,
      claimMs: this.#config.timerClaimMs ?? DEFAULT_TIMER_CLAIM_MS,
      ownerTimeoutMs:
        this.#recovery && ownerTimeoutMs(this.#recovery.heartbeatIntervalMs),
      mismatchGraceMs: this.#definitionGraceMs,
      capacity: () => this.#maxConcurrentRuns - this.#active.size,
      known: () =>
        this.registry.list().map((compiled) => ({
          workflowId: compiled.id,
          hash: compiled.hash,
        })),
      loadable: () =>
        this.#workflowLoader
          ?.ids()
          .filter((workflowId) => !this.registry.has(workflowId)) ?? [],
      scheduledWorkflows: () => scheduledWorkflowIds(this.registry),
      lookAhead: !!this.#config.quietWhenIdle,
      onTimer: (timer) => handleTimer(timerDeps, timer),
      onSchedule: (claimed) => fireSchedule(scheduleDeps, claimed),
      onError: (message, error) => this.#logger.error(message, error),
    })
  }

  /**
   * Stops taking new work, waits up to the grace period for running runs,
   * then gives up every lease so other instances continue at once.
   */
  async shutdown(options: { graceMs?: number } = {}) {
    this.#stopping = true
    const graceMs = options.graceMs ?? 10_000
    const deadline = this.#clock.now() + graceMs
    await this.#dispatcher?.stop(graceMs)
    this.#dispatcher = undefined

    // Heartbeats keep renewing the leases of runs that drain.
    await this.#drain(deadline - this.#clock.now())
    for (const executor of this.#active.values()) {
      executor.abort()
    }
    await this.#periodic.stop()
    await this.#safely(
      () => this.#config.outbox?.shutdown(),
      "The outbox failed to shut down"
    )

    if (this.#booted) {
      // Drop the wake claim before handing runs over, so another worker can
      // win the wake this shutdown publishes.
      await this.#safely(
        () => this.#config.notifier?.releaseWake(this.instanceId),
        "Failed to release the wake claim on shutdown"
      )
      try {
        const released = await this.store.releaseLeasesOf(this.instanceId)
        await this.#resumeLater(released)
        if (this.#recovery) {
          await this.store.removeWorker(this.instanceId)
        }
      } catch (error) {
        this.#logger.error("Failed to hand runs over on shutdown", error)
      }
    }

    this.#handles.stop()
    await this.#stopSubscription()
    this.#booted = undefined
  }

  /**
   * Subscribes to the notifier in the background: without it the engine still
   * works, polling instead.
   */
  #subscribe() {
    const notifier = this.#config.notifier
    if (!notifier) {
      return
    }
    this.#stopConnectionWatch?.()
    // A pass now catches wakes lost while disconnected, and the next sleep
    // uses the poll interval of the new state.
    this.#stopConnectionWatch = notifier.onConnectionChange?.(() =>
      this.#dispatcher?.wake()
    )
    const subscription = {}
    this.#subscription = subscription
    notifier
      .subscribe((message) => this.#onMessage(message), {
        wake: this.#dispatches,
      })
      .then(
        async (unsubscribe) => {
          if (this.#subscription === subscription) {
            this.#unsubscribe = unsubscribe
          } else {
            await unsubscribe()
          }
        },
        (error) => {
          this.#logger.warn(
            `The workflow engine notifier is unavailable, falling back to polling: ${error}`
          )
        }
      )
      .catch((error) =>
        this.#logger.error("Failed to unsubscribe from the notifier", error)
      )
  }

  async #stopSubscription() {
    this.#subscription = undefined
    this.#stopConnectionWatch?.()
    this.#stopConnectionWatch = undefined
    const unsubscribe = this.#unsubscribe
    this.#unsubscribe = undefined
    await this.#safely(
      () => unsubscribe?.(),
      "Failed to unsubscribe from the notifier"
    )
  }

  /**
   * Resolves once no executor runs in this process, or after the grace period.
   */
  async #drain(graceMs: number) {
    if (!this.#active.size || graceMs <= 0) {
      return
    }
    let done!: () => void
    const drained = new Promise<void>((resolve) => (done = resolve))
    this.#drained.add(done)
    await waitAtMost(this.#clock, drained, graceMs)
    this.#drained.delete(done)
  }

  /**
   * Resolves when the run finishes or can make no progress until something
   * outside completes a step.
   */
  async start(options: StartOptions): Promise<RunHandle> {
    // Steps of runs still draining may start children.
    if (this.#stopping && !this.currentScope()) {
      throw new EngineStoppedError(
        `Cannot start workflow "${options.workflowId}": the workflow engine is shutting down or stopped`
      )
    }
    await this.#autoBoot()
    const compiled = this.registry.get(options.workflowId)
    const workflowOptions = {
      ...compiled.definition.options,
      ...(options.options ?? {}),
    }
    // A child that completes its parent's step must survive until the parent
    // can be resumed from the store.
    const durability = durabilityFor(
      compiled.durability,
      options.parent?.completeStep
        ? { ...workflowOptions, durability: "full" }
        : workflowOptions,
      compiled.definition.steps
    )
    const now = this.#clock.now()
    const transactionId = options.transactionId ?? ulid()
    const id = `wf_run_${ulid()}`

    const parentScope = options.parent
    let rootRunId: string | null = null
    let parentStepAttempt: number | undefined
    if (parentScope) {
      const scope = this.currentScope()
      rootRunId = scope?.rootRunId ?? parentScope.runId
      parentStepAttempt = await this.#childRuns.parentStepAttempt(
        parentScope,
        scope
      )
      const attempt = parentStepAttempt
      if (!parentScope.completeStep && attempt !== undefined && attempt > 1) {
        const earlier = await this.#childRuns.interruptedAttemptChild(
          compiled.id,
          parentScope,
          attempt,
          { transactionId, input: options.input },
          scope?.runId === parentScope.runId &&
            scope.stepId === parentScope.stepId
            ? scope
            : undefined
        )
        if (earlier) {
          return (await this.#handles.load(earlier.id)).wait()
        }
      }
    }

    const newRun: NewRun = {
      id,
      workflowId: compiled.id,
      transactionId,
      status: "running",
      durability,
      definitionHash: compiled.hash,
      input: options.input,
      context: options.context ?? {},
      metadata: { ...(options.metadata ?? {}) },
      errors: [],
      flags: {},
      parentRunId: parentScope?.runId ?? null,
      parentStepId: parentScope?.stepId ?? null,
      rootRunId,
      parentStepAttempt: parentStepAttempt ?? null,
      completesParentStep: !!parentScope?.completeStep,
      idempotent: !!workflowOptions.idempotent,
      retentionMs:
        workflowOptions.retentionTimeMs ??
        (parentScope ? CHILD_RETENTION_MS : null),
      cancelRequestedAt: null,
      timeoutMs: workflowOptions.timeoutMs ?? null,
    }

    let record: RunRecord
    let lease: Lease | null = null
    if (durability === "none") {
      const { timeoutMs, ...run } = newRun
      record = {
        ...run,
        deadlineAt: timeoutMs ? new Date(now + timeoutMs) : null,
        createdAt: new Date(now),
        updatedAt: new Date(now),
        steps: [],
      }
    } else {
      const timers: NewTimer[] = newRun.timeoutMs
        ? [
            runTimeoutTimer(
              { id, workflowId: compiled.id, definitionHash: compiled.hash },
              newRun.timeoutMs
            ),
          ]
        : []
      const created = await this.store.createRun(
        newRun,
        {
          unique: options.unique ?? true,
          idempotent: !!workflowOptions.idempotent,
        },
        { owner: this.instanceId, ttlMs: this.#leaseTtlMs },
        timers
      )

      if (created.kind === "running") {
        throw new TransactionAlreadyStartedError(transactionId)
      }
      if (created.kind === "finished") {
        return this.#handles.fromRecord(created.run, { existing: true })
      }
      record = { ...created.run, steps: [] }
      lease = created.lease
    }

    if (options.locals) {
      this.#locals.set(id, options.locals)
    }
    const executor = this.#launch(compiled, record, lease)

    try {
      await executor.execute()
    } catch (error) {
      // A failed write left the run to a resume timer: it continues.
      if (!lease || !executor.writeFailed) {
        throw error
      }
      return await this.#continueAbandoned(id, error, options.locals)
    }
    const handle = this.#handles.fromExecutor(executor)
    if (this.#waitsForAutoRetry(executor)) {
      try {
        return await this.#handles.waitAutoRetry(handle, compiled)
      } finally {
        this.#dropLocals(id)
      }
    }
    return handle
  }

  /**
   * A stored run whose write failed was given up to a resume timer, and
   * continues. Its caller gets its outcome rather than the error: the run is
   * continued here, with the caller's locals, after a short wait. If another
   * instance has it, the caller gets it as it stands.
   */
  async #continueAbandoned(
    runId: string,
    error: unknown,
    locals: Record<string, unknown> | undefined
  ): Promise<RunHandle> {
    this.#logger.error(
      `Run ${runId} stopped after a failed write and is continued again`,
      error
    )
    for (const delayMs of CONTINUE_ABANDONED_DELAYS_MS) {
      await sleep(this.#clock, delayMs)
      if (locals) {
        this.#locals.set(runId, locals)
      }
      const handle = await this.#continue(runId).then(
        async (result) => {
          if (result.handle) {
            return result.handle
          }
          const record =
            result.outcome === "busy" ? await this.store.loadRun(runId) : null
          return record ? this.#handles.fromRecord(record) : undefined
        },
        () => undefined
      )
      this.#dropLocals(runId)
      if (handle) {
        return handle
      }
    }
    throw error
  }

  async #driveCreatedRun(
    compiled: CompiledWorkflow,
    record: RunRecord,
    lease: Lease | null
  ): Promise<RunHandle> {
    const executor = this.#launch(compiled, record, lease)
    await executor.execute()
    return this.#handles.fromExecutor(executor)
  }

  /**
   * An executor for a run just created. Runs started without locals, such as
   * scheduled ones, get them from the extensions, as resumed runs do.
   */
  #launch(compiled: CompiledWorkflow, record: RunRecord, lease: Lease | null) {
    const executor = this.#executor(
      compiled,
      record,
      lease,
      this.#localsFor(record),
      { storeNow: record.createdAt }
    )
    this.#emit(
      {
        name: "runStarted",
        runId: record.id,
        workflowId: compiled.id,
        transactionId: record.transactionId,
        status: "running",
        snapshot: () => executor.state.snapshot(),
      },
      record.durability
    )
    return executor
  }

  /**
   * A run parked on automatic retries is waited for when some instance will
   * dispatch its timers.
   */
  #waitsForAutoRetry(executor: Executor) {
    return (
      executor.parkedForAutoRetry &&
      (!!this.#dispatcher || this.mode === "server")
    )
  }

  async completeStep(
    target: StepTarget,
    result: { output?: unknown; compensateInput?: unknown }
  ): Promise<RunHandle> {
    const output = result.output
    return this.#settleWaitingStep(target, "success", {
      kind: "output",
      output,
      compensateInput:
        result.compensateInput !== undefined ? result.compensateInput : output,
    })
  }

  async failStep(
    target: StepTarget,
    error: unknown,
    options: { permanent?: boolean } = {}
  ): Promise<RunHandle> {
    return this.#settleWaitingStep(target, "failure", {
      kind: "failure",
      error: serializeError(error),
      permanent: !!options.permanent,
    })
  }

  async retryStep(target: StepTarget): Promise<RunHandle> {
    const run = await this.#targetRun(target, target.stepId)
    const timer = resumeTimer(run, 0)
    // A retry timer left for the step would relaunch it a second time.
    const result = await this.store.requestStepRetry(
      run.id,
      target.stepId,
      timer,
      { deleteTimers: [timerId.retry(run.id, target.stepId)] }
    )
    if (!result.ok) {
      throw new StepNotWaitingError("retry", result.status ?? "pending")
    }
    return this.#continueAfterOutsideChange(run.id, result.timerGeneration)
  }

  /**
   * Runs the failed compensations of a `failed` run again, with their full
   * retry policy.
   */
  async retryCompensation(target: RunTarget): Promise<RunHandle> {
    const run = await this.#targetRun(target)
    const retried = await this.store.requestCompensationRetry(
      run.id,
      resumeTimer(run, 0)
    )
    if (!retried) {
      throw new CompensationNotFailedError(run.id)
    }
    return this.#continueAfterOutsideChange(run.id)
  }

  async cancel(target: RunTarget): Promise<RunHandle> {
    await this.#autoBoot()
    const run =
      target.snapshot?.durability === "none"
        ? target.snapshot
        : await this.#targetRun(target)

    if (run.status === "failed") {
      throw new CancelNotAllowedError(
        "Cannot revert a permanent failed transaction."
      )
    }
    if (run.status === "compensating") {
      throw new CancelNotAllowedError(
        "Cannot revert a transaction that is already compensating."
      )
    }
    if (run.status === "compensated" || run.status === "cancelled") {
      return this.#handles.fromRecord(run)
    }

    if (run.durability === "none") {
      return this.#cancelSnapshot(run, target.locals ?? {})
    }

    await this.store.requestCancel(run.id, resumeTimer(run, 0))
    return this.#continueAfterOutsideChange(run.id)
  }

  /**
   * Continues a run held by nobody. With `force`, takes the run over even if
   * another instance holds its lease.
   */
  async resume(
    runId: string,
    options: { force?: boolean } = {}
  ): Promise<RunHandle> {
    const result = await this.#continue(runId, { force: options.force })
    return result.handle ?? this.#handles.load(runId)
  }

  async getRun(runId: string, opts: { steps?: boolean } = {}) {
    return this.store.loadRun(runId, opts)
  }

  async findRun(
    workflowId: string,
    transactionId: string,
    opts: { steps?: boolean } = {}
  ) {
    return this.store.findRun(workflowId, transactionId, opts)
  }

  async queryRuns(filter: RunFilter, page?: Page) {
    return this.store.queryRuns(filter, page)
  }

  async listSchedules() {
    return this.store.listSchedules()
  }

  /**
   * Sets every instance's heartbeat to now, so recovery takes none for dead,
   * such as after the database was restored from a snapshot.
   */
  async refreshWorkerHeartbeats() {
    await this.store.refreshWorkerHeartbeats()
  }

  async #autoBoot() {
    if (this.#config.autoBoot !== false && !this.#stopping) {
      await this.boot()
    }
  }

  #executor(
    compiled: CompiledWorkflow,
    record: RunRecord,
    lease: Lease | null,
    locals: Record<string, unknown>,
    options: { resumed?: boolean; storeNow?: Date } = {}
  ) {
    return new Executor(
      this.#runtime,
      compiled,
      new RunState(compiled, record),
      lease,
      locals,
      options
    )
  }

  async #cancelSnapshot(
    record: RunRecord,
    locals: Record<string, unknown>
  ): Promise<RunHandle> {
    const compiled = this.registry.get(record.workflowId)
    const executor = this.#executor(
      compiled,
      { ...record, cancelRequestedAt: new Date(this.#clock.now()) },
      null,
      locals
    )
    await executor.execute()
    return this.#handles.fromExecutor(executor)
  }

  /**
   * Lets the engine load workflows it is asked to continue but has not
   * registered, such as ones a build defers until first use. `ids` lists the
   * workflows `load` can register; `load` also runs before every continued
   * run, so it can load what the workflow needs, such as hook handlers.
   */
  setWorkflowLoader(loader: WorkflowLoader | undefined) {
    this.#workflowLoader = loader
  }

  /**
   * Returns nothing when there is nothing to wait for: no loader, or a loader
   * that finished synchronously.
   */
  #loadWorkflow(workflowId: string): Promise<void> | undefined {
    const loader = this.#workflowLoader
    if (!loader) {
      return
    }
    const failed = (error: unknown) =>
      this.#logger.error(`Failed to load workflow "${workflowId}"`, error)
    try {
      const loading = loader.load(workflowId)
      return loading ? Promise.resolve(loading).catch(failed) : undefined
    } catch (error) {
      failed(error)
      return
    }
  }

  get #definitionGraceMs() {
    return this.#config.definitionGraceMs ?? DEFAULT_DEFINITION_GRACE_MS
  }

  get #maxConcurrentRuns() {
    return this.#config.maxConcurrentRuns ?? DEFAULT_MAX_CONCURRENT_RUNS
  }

  get #maxStepOutputBytes() {
    return this.#config.maxStepOutputBytes ?? DEFAULT_MAX_STEP_OUTPUT_BYTES
  }

  /**
   * A completion whose output cannot be stored fails the step permanently.
   */
  #storable<T extends StepOutcome | undefined>(
    stepId: string,
    outcome: T
  ): T | StepOutcome {
    if (outcome?.kind !== "output") {
      return outcome
    }
    const unstorable = unstorableOutput(
      stepId,
      outcome,
      this.#maxStepOutputBytes
    )
    return unstorable
      ? { kind: "failure", error: serializeError(unstorable), permanent: true }
      : outcome
  }

  async #settleWaitingStep(
    target: StepTarget,
    operation: "success" | "failure",
    outcome: StepOutcome
  ): Promise<RunHandle> {
    const run = await this.#targetRun(target, target.stepId)
    const result = await this.store.completeWaitingStep(
      run.id,
      target.stepId,
      this.#storable(target.stepId, outcome),
      resumeTimer(run, 0),
      { attempt: target.attempt }
    )
    if (!result.ok) {
      throw new StepNotWaitingError(
        operation,
        result.status ?? "pending",
        target.attempt
      )
    }

    return this.#continueAfterOutsideChange(run.id, result.timerGeneration)
  }

  /**
   * After a completion, retry or cancel was written together with a resume
   * timer: continue inline when this instance may, otherwise leave the timer
   * to a worker.
   */
  async #continueAfterOutsideChange(
    runId: string,
    timerGeneration?: number
  ): Promise<RunHandle> {
    if (this.mode === "server") {
      this.#wakeWorkers()
      return this.#handles.load(runId)
    }

    const result = await this.#continue(
      runId,
      timerGeneration !== undefined
        ? {
            completeTimer: {
              id: timerId.resume(runId),
              generation: timerGeneration,
            },
          }
        : {}
    )
    if (result.outcome === "busy") {
      this.#wakeWorkers()
      return this.#handles.load(runId)
    }
    if (
      result.outcome !== "notified" &&
      !result.timerCompleted &&
      timerGeneration !== undefined
    ) {
      // Left behind, the timer only continues the run once more.
      await this.store
        .completeTimer(timerId.resume(runId), timerGeneration)
        .catch((error) =>
          this.#logger.warn(
            `Failed to complete the resume timer of run ${runId}: ${error}`
          )
        )
    }
    return result.handle ?? this.#handles.load(runId)
  }

  /**
   * The stored run a call from outside is for, with the step it names.
   */
  async #targetRun(target: RunTarget, stepId?: string): Promise<RunRecord> {
    await this.#autoBoot()
    let run: RunRecord | null = null
    if (target.runId) {
      run = await this.store.loadRun(target.runId)
    } else if (target.workflowId && target.transactionId) {
      run = await this.store.findRun(target.workflowId, target.transactionId)
    }
    if (!run) {
      throw new RunNotFoundError(target.transactionId ?? target.runId ?? "")
    }
    const compiled = this.registry.find(run.workflowId)
    if (!compiled) {
      throw new WorkflowNotRegisteredError(run.workflowId)
    }
    if (stepId !== undefined && !compiled.indexById.has(stepId)) {
      throw new StepNotFoundError(stepId, run.transactionId)
    }
    return run
  }

  /**
   * Continues the run inline when this process can take its lease. If another
   * executor in this process holds it, that executor is told to reload.
   */
  async #continue(
    runId: string,
    options: ContinueOptions = {}
  ): Promise<ContinueResult> {
    const active = this.#active.get(runId)
    if (active) {
      return this.#notifyActive(active, runId, options)
    }

    // A stopping instance takes on no run: another instance, or this one
    // after a restart, resumes it from the timer.
    if (this.#stopping) {
      await this.#resumeLater([runId], { onlyEarlier: true })
      this.#dropLocals(runId)
      return { outcome: "busy" }
    }

    const acquired = await this.store.acquireLease(
      runId,
      this.instanceId,
      this.#leaseTtlMs,
      { force: options.force, load: true }
    )
    if (!acquired.ok) {
      this.#dropLocals(runId)
      return { outcome: acquired.reason === "missing" ? "done" : "busy" }
    }

    const resumed = await this.#resumeWithLease(runId, acquired, options)
    if ("outcome" in resumed) {
      return resumed
    }
    const { executor } = resumed

    this.#emit(
      {
        name: "runResumed",
        runId,
        workflowId: executor.state.run.workflowId,
        transactionId: executor.state.run.transactionId,
        status: executor.state.status,
        snapshot: () => executor.state.snapshot(),
      },
      executor.durability
    )

    await executor.execute()
    return {
      outcome: "done",
      handle: this.#handles.fromExecutor(executor),
      timerCompleted: executor.timerCompleted,
    }
  }

  async #notifyActive(
    active: Executor,
    runId: string,
    options: ContinueOptions
  ): Promise<ContinueResult> {
    if (options.retryStepId) {
      // A parking executor launches nothing more: the deferred timer retries
      // the step once it detached.
      if (active.parking) {
        return { outcome: "busy" }
      }
      active.retryScheduledStep(options.retryStepId)
    }
    const scope = currentScope()
    if (scope?.runId === runId || scope?.rootRunId === runId) {
      // A step of the run waits for this call.
      active.notify()
      return { outcome: "notified", handle: this.#handles.fromExecutor(active) }
    }
    const idle = this.#handles.waitIdle(runId)
    active.notify()
    return { outcome: "notified", handle: await idle }
  }

  /**
   * The executor that continues a run this instance just leased, or why the
   * run is not continued here. The lease is released when it is not.
   */
  async #resumeWithLease(
    runId: string,
    acquired: Extract<AcquireLeaseResult, { ok: true }>,
    options: ContinueOptions
  ): Promise<{ executor: Executor } | ContinueResult> {
    const lease = acquired.lease
    const giveUp = async (result: ContinueResult) => {
      await this.store.releaseLease(lease)
      this.#dropLocals(runId)
      return result
    }

    try {
      const record =
        acquired.run !== undefined
          ? acquired.run
          : await this.store.loadRun(runId, { steps: true })
      if (!record) {
        return giveUp({ outcome: "done" })
      }
      const resumable =
        !isFinalRunStatus(record.status) ||
        (record.status === "succeeded" && !!record.cancelRequestedAt)
      if (!resumable) {
        return giveUp({
          outcome: "done",
          handle: this.#handles.fromRecord(record),
        })
      }

      const loading = this.#loadWorkflow(record.workflowId)
      if (loading) {
        await loading
      }
      // Another instance may have the run's definition: within the grace,
      // the run waits for it on a timer only such an instance claims.
      const compiled = this.registry.find(record.workflowId)
      const graceEndsAt = lastWriteAt(record) + this.#definitionGraceMs
      if (
        !compiled ||
        (compiled.hash !== record.definitionHash &&
          acquired.now.getTime() < graceEndsAt)
      ) {
        await this.store.scheduleTimers([resumeTimer(record, 0)], {
          onlyEarlier: true,
        })
        return giveUp({ outcome: "busy" })
      }

      const executor = this.#executor(
        compiled,
        record,
        lease,
        this.#localsFor(record),
        { resumed: true, storeNow: acquired.now }
      )

      // Without step rows there is nothing to resume from.
      if (record.durability === "summary" && !isFinalRunStatus(record.status)) {
        await executor.fail(new RunInterruptedError(record.workflowId), {
          interrupted: true,
        })
        return { outcome: "done", handle: this.#handles.fromExecutor(executor) }
      }

      executor.prepareResume({
        missingSteps: missingSteps(compiled, record),
        stepsWithChildren: await this.#interruptedStepsWithChildren(record),
        retryStepId: options.retryStepId,
        completeTimer: options.completeTimer,
      })
      return { executor }
    } catch (error) {
      await this.store.releaseLease(lease)
      throw error
    }
  }

  /**
   * The interrupted steps whose attempt, or an earlier one it took the child
   * over from, started a child run that has not failed. Recovery continues that child, so running the step again only
   * takes it over.
   */
  async #interruptedStepsWithChildren(record: RunRecord) {
    const attempts = new Map(
      (record.steps ?? [])
        .filter((step) => step.status === "running")
        .map((step) => [step.stepId, step.attempt])
    )
    if (!attempts.size) {
      return new Set<string>()
    }
    const [children] = await this.store.queryRuns({
      parentRunId: record.id,
      statusNot: ["compensated", "cancelled", "failed"],
    })
    return new Set(
      children
        .filter((child) => {
          const attempt = child.parentStepId
            ? attempts.get(child.parentStepId)
            : undefined
          return (
            attempt !== undefined &&
            (typeof child.parentStepAttempt !== "number" ||
              child.parentStepAttempt <= attempt)
          )
        })
        .map((child) => child.parentStepId!)
    )
  }

  async #resumeLater(runIds: string[], opts: { onlyEarlier?: boolean } = {}) {
    if (!runIds.length) {
      return
    }
    const [runs] = await this.store.queryRuns({ ids: runIds })
    await this.store.scheduleTimers(
      runs.map((run) => resumeTimer(run, 0)),
      opts
    )
    this.#wakeWorkers()
  }

  /**
   * An instance that can take the work wakes its own dispatcher. A server, or
   * a worker that is already full, publishes a wake so one other worker looks
   * for it.
   */
  #wakeWorkers() {
    if (this.#dispatches && this.#dispatcher && this.#hasCapacity()) {
      this.#dispatcher.wake()
      return
    }
    this.#publishWake(false)
  }

  #hasCapacity() {
    return (
      this.#active.size + (this.#dispatcher?.inflight ?? 0) <
      this.#maxConcurrentRuns
    )
  }

  #publishWake(forwarded: boolean) {
    this.#config.notifier
      ?.publish({
        type: "wake",
        origin: this.instanceId,
        ...(forwarded ? { forwarded: true } : {}),
      })
      .catch((error) =>
        this.#logger.warn(`Failed to publish a wake-up: ${error}`)
      )
  }

  #onMessage(message: NotifierMessage) {
    if (message.origin === this.instanceId) {
      return
    }
    if (message.type === "wake") {
      void this.#onWake(message)
      return
    }
    if (message.name === "runFinished") {
      this.#handles.remoteFinished(message.runId, message.status as RunStatus)
    } else if (message.name === "stepWaiting") {
      this.#handles.remoteStepWaiting(message.runId)
    }
    this.#emitter.emit({
      name: message.name,
      runId: message.runId,
      workflowId: message.workflowId,
      transactionId: message.transactionId,
      status: message.status as RunStatus,
      stepId: message.stepId,
      remote: true,
    })
  }

  /**
   * One worker wins the claim and drains due work. A worker that wins but
   * cannot take more releases the claim and, once, offers it to someone else.
   */
  async #onWake(message: Extract<NotifierMessage, { type: "wake" }>) {
    if (!this.#dispatches) {
      return
    }
    try {
      const notifier = this.#config.notifier
      const won =
        !notifier || (await notifier.claimWake(this.instanceId, WAKE_LOCK_MS))
      if (!won) {
        return
      }
      if (this.#dispatcher && this.#hasCapacity()) {
        this.#dispatcher.wake()
        return
      }
      await notifier?.releaseWake(this.instanceId)
      if (!message.forwarded) {
        this.#publishWake(true)
      }
    } catch (error) {
      this.#logger.warn(`Failed to claim a wake-up: ${error}`)
    }
  }

  /**
   * Locals are kept only while this instance may still continue the run.
   */
  #dropLocals(runId: string) {
    if (
      !this.#active.has(runId) &&
      !this.#asyncAttempts.runs(runId) &&
      !this.#handles.hasAutoRetryWaiter(runId)
    ) {
      this.#locals.delete(runId)
    }
  }

  #localsFor(record: RunRecord) {
    const known = this.#locals.get(record.id)
    if (known) {
      return known
    }
    for (const extension of this.#extensions) {
      const locals = extension.resolveLocals?.(record)
      if (locals) {
        return locals
      }
    }
    return {}
  }

  #emit(
    event: RunEvent,
    durability: Durability | undefined = this.#active.get(event.runId)
      ?.durability
  ) {
    this.#emitter.emit(event)
    const notifier = this.#config.notifier
    if (
      notifier &&
      !event.remote &&
      durability &&
      durability !== "none" &&
      PUBLISHED_EVENTS.has(event.name)
    ) {
      notifier
        .publish({
          type: "event",
          origin: this.instanceId,
          name: event.name,
          runId: event.runId,
          workflowId: event.workflowId,
          transactionId: event.transactionId,
          status: event.status,
          stepId: event.stepId,
        })
        .catch((error) =>
          this.#logger.warn(
            `Failed to publish "${event.name}" of run ${event.runId}: ${error}`
          )
        )
    }
  }

  /**
   * Runs a hook whose failure is logged and stops nothing else.
   */
  async #safely(hook: () => unknown, description: string) {
    try {
      await hook()
    } catch (error) {
      this.#logger.error(description, error)
    }
  }

  #background(task: () => Promise<unknown>, description: string) {
    task().catch((error) => this.#logger.error(description, error))
  }

  #createRuntime(): ExecutorRuntime {
    return {
      engineId: this.engineId,
      instanceId: this.instanceId,
      mode: this.mode,
      store: this.store,
      clock: this.#clock,
      extensions: this.#extensions,
      outbox: this.#config.outbox,
      logger: this.#logger,
      asyncAttempts: this.#asyncAttempts,
      childRuns: this.#childRuns,
      emit: (event) => this.#emit(event),
      attach: (executor) => {
        this.#active.set(executor.runId, executor)
      },
      detach: (executor) => this.#detach(executor),
      continueRun: (runId) => this.#continue(runId),
      // Resolves once the outcome is written, so the step stays listed as
      // owned until then.
      completeFromBackground: (executor, index, attempt, outcome) =>
        this.#completeFromBackground(executor, index, attempt, outcome).catch(
          (error) =>
            this.#logger.error(
              `Failed to complete step "${executor.compiled.steps[index].id}"`,
              error
            )
        ),
      wakeWorkers: () => this.#wakeWorkers(),
      timersArmed: (dueAt) => {
        for (const at of dueAt) {
          this.#dispatcher?.wakeAt(at)
        }
      },
      ephemeralRetentionMs:
        this.#config.ephemeralRetentionMs ?? DEFAULT_EPHEMERAL_RETENTION_MS,
      maxStepOutputBytes: this.#maxStepOutputBytes,
      finished: (executor) =>
        this.#finalize(
          this.#handles.fromExecutor(executor),
          executor.locals,
          executor.parentCompletion
        ),
    }
  }

  /**
   * Writes an async handler's outcome as a completion from outside, as if
   * another process reported it.
   */
  async #completeFromBackground(
    executor: Executor,
    index: number,
    attempt: number,
    outcome: InvokeOutcome
  ) {
    const node = executor.compiled.steps[index]
    const run = executor.state.run
    if (!executor.stored) {
      return
    }
    const stored = this.#storable(
      node.id,
      backgroundOutcome(node.options, outcome)
    )
    if (stored) {
      const result = await this.store.completeWaitingStep(
        run.id,
        node.id,
        stored,
        resumeTimer(run, 0),
        { attempt }
      )
      if (result.ok) {
        await this.#continueAfterOutsideChange(run.id, result.timerGeneration)
        return
      }
    }
    // A step compensating since its handler started waits for it to return,
    // and is compensated with its output.
    if (
      await this.store.clearStepOwner(
        run.id,
        node.id,
        attempt,
        stored?.kind === "output" ? stored : undefined
      )
    ) {
      await this.#continueAfterOutsideChange(run.id)
    } else if (stored) {
      this.#dropLocals(run.id)
    }
  }

  #detach(executor: Executor) {
    if (this.#active.get(executor.runId) !== executor) {
      return
    }
    this.#active.delete(executor.runId)
    if (executor.lost) {
      this.#locals.delete(executor.runId)
    } else if (!this.#waitsForAutoRetry(executor)) {
      this.#dropLocals(executor.runId)
    }
    this.#handles.executorIdle(executor)
    if (!this.#active.size) {
      this.#drained.forEach((done) => done())
    }
  }

  /**
   * Every way a run ends goes through here. A child that completes its
   * parent's step did so in its final commit, as `parentCompletion` says.
   */
  async #finalize(
    handle: RunHandle,
    locals: Record<string, unknown>,
    completion?: CompletionResult
  ) {
    const run = handle.run
    this.#locals.delete(run.id)

    await this.#safely(
      () => this.#config.outbox?.runFinished(run),
      `The outbox failed after run ${run.id}`
    )
    for (const extension of this.#extensions) {
      await this.#safely(
        () => extension.onRunFinished?.(run, locals),
        `Extension "${extension.name}" failed after run ${run.id}`
      )
    }

    this.#emit(
      {
        name: "runFinished",
        runId: run.id,
        workflowId: run.workflowId,
        transactionId: run.transactionId,
        status: run.status,
        result: handle.result,
        errors: run.errors,
        snapshot: () => run,
      },
      run.durability
    )

    if (completion?.ok) {
      this.#continueParentLater(run.parentRunId!, completion.timerGeneration)
    } else if (completion) {
      // A step that is not waiting yet picks the child up before its run
      // parks, see `ChildRuns.settleFinished`.
      this.#logger.warn(
        `Run ${run.id} could not complete step "${
          run.parentStepId
        }" of its parent ${run.parentRunId}, whose status is ${
          completion.status ?? "not waiting"
        }`
      )
    }

    this.#handles.finished(handle)
  }

  /**
   * The parent continues outside the child's run and its context: from the
   * resume timer already written when this instance dispatches timers,
   * otherwise on the next turn.
   */
  #continueParentLater(runId: string, timerGeneration?: number) {
    if (this.#dispatcher) {
      this.#wakeWorkers()
      return
    }
    outsideScope(() =>
      setImmediate(() =>
        this.#background(
          () => this.#continueAfterOutsideChange(runId, timerGeneration),
          `Failed to continue run ${runId}`
        )
      )
    )
  }
}

/**
 * Step ids of a run that the registered definition no longer has.
 */
function missingSteps(compiled: CompiledWorkflow, record: RunRecord): string[] {
  if (compiled.hash === record.definitionHash) {
    return []
  }
  return (record.steps ?? [])
    .filter((step) => step.status !== "pending")
    .map((step) => step.stepId)
    .filter((stepId) => !compiled.indexById.has(stepId))
}

/**
 * When the run was last written: commits that only record steps do not move
 * the run's `updatedAt`.
 */
function lastWriteAt(run: RunRecord) {
  let last = new Date(run.updatedAt).getTime()
  for (const step of run.steps ?? []) {
    for (const at of [step.startedAt, step.finishedAt]) {
      if (at) {
        last = Math.max(last, new Date(at).getTime())
      }
    }
  }
  return last
}
