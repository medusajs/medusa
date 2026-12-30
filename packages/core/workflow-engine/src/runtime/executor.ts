import { CompiledWorkflow } from "../definition/compile"
import {
  RunStatus,
  StepAction,
  StepContext,
  StepError,
  StepResult,
  StepStatus,
} from "../definition/types"
import {
  DefinitionMismatchError,
  LeaseLostError,
  RunTimeoutError,
  StepInterruptedError,
  WorkflowEngineError,
} from "../errors"
import { RunEvent, RunEventName } from "../events/emitter"
import { Outbox, outboxChanges } from "../outbox/outbox"
import {
  deserializeError,
  serializedSize,
  serializeError,
} from "../serialization/serializer"
import { resumeTimer, retryTimer, stepTimeoutTimer } from "../scheduling/timers"
import {
  CompletionResult,
  Lease,
  NewTimer,
  RunChanges,
  RunFlags,
  StepRecord,
  Store,
} from "../store/store"
import { AsyncAttempts } from "./async-attempts"
import { ChildRuns, parentCompletion } from "./child-runs"
import { Clock, sleep, waitAtMost } from "./clock"
import { composeAround, EngineExtension } from "./middleware"
import { RunState, waitingOn } from "./run-state"
import { runInScope } from "./scope"
import {
  invokeOnce,
  InvokeOutcome,
  InvokeRequest,
  backgroundOutcome,
  unstorableOutput,
} from "./step-invoker"

/**
 * A stored run's attempt failed while the engine shuts down. The run is
 * handed over as it is stored, with the step running, as when the lease is
 * lost: the shutdown releases the lease and the next holder runs it again.
 */
class HandedOverOnShutdown extends Error {}

export interface ExecutorRuntime {
  engineId: string
  instanceId: string
  mode: "shared" | "worker" | "server"
  store: Store
  clock: Clock
  extensions: EngineExtension[]
  outbox?: Outbox
  logger: {
    error(message: string, error?: unknown): void
    warn(message: string): void
  }
  asyncAttempts: AsyncAttempts
  childRuns: ChildRuns
  emit(event: RunEvent): void
  attach(executor: Executor): void
  detach(executor: Executor): void
  continueRun(runId: string): Promise<unknown>
  completeFromBackground(
    executor: Executor,
    index: number,
    attempt: number,
    outcome: InvokeOutcome
  ): Promise<void>
  /**
   * Tells dispatchers that a timer is due now.
   */
  wakeWorkers(): void
  /**
   * Tells this instance's dispatcher when timers it just armed are due, so it
   * does not wait for its next poll.
   */
  timersArmed(dueAt: Date[]): void
  ephemeralRetentionMs: number
  maxStepOutputBytes: number
  finished(executor: Executor): Promise<void>
}

// How long a run whose executor failed waits before it is resumed.
const RESUME_AFTER_ERROR_MS = 5_000
// A compensation that waits for an async handler still running is continued
// when that handler returns or its instance is found dead. This resume only
// keeps the run from looking stranded meanwhile.
const OWNER_WAIT_RESUME_MS = 60_000
// Every step that may have had an effect is compensated. A `running` step was
// interrupted with an unknown outcome.
const COMPENSATE_FROM: ReadonlySet<StepStatus> = new Set([
  "running",
  "succeeded",
  "failed",
  "timed_out",
  "compensating",
])

type SettlementBody =
  | InvokeOutcome
  | { kind: "retry_scheduled"; error: unknown; retryAfterMs?: number }

type Settlement = { index: number } & SettlementBody

export interface ResumeOptions {
  /**
   * Step ids of the stored run that the registered definition no longer has.
   */
  missingSteps: string[]
  /**
   * Interrupted steps that run again whatever their retries, since the child
   * run their attempt started goes on.
   */
  stepsWithChildren?: ReadonlySet<string>
  retryStepId?: string
  /**
   * A resume timer the next commit deletes, if it still has this generation,
   * instead of a write of its own.
   */
  completeTimer?: { id: string; generation: number }
}

/**
 * Drives one run in this process while it holds the run's lease. A run with
 * durability `none` has no lease and is never stored.
 */
export class Executor {
  readonly runId: string
  /**
   * The run's timeout, as its stored deadline says.
   */
  readonly timeoutMs: number

  #lease: Lease | null
  #locals: Record<string, unknown>
  #resultValue: unknown
  #resultError: unknown
  #cancelRequested: boolean
  #timedOut = false
  #running = new Map<number, AbortController>()
  #compensating = new Set<AbortController>()
  #settled: Settlement[] = []
  #wake: (() => void) | null = null
  #externalPending = false
  #failing = false
  #handOff = false
  #checkedBeforePark = false
  #parking = false
  #resumed = false
  #storeClockOffsetMs = 0
  #aborted = false
  #pendingTimers: NewTimer[] = []
  /**
   * Steps that were running when the run timed out. They keep their results
   * but carry the timeout error.
   */
  #inFlightAtTimeout = new Set<number>()
  #commitChain: Promise<unknown> = Promise.resolve()
  /**
   * How many of the run's errors the store has. Errors are only appended.
   */
  #storedErrorCount: number
  /**
   * The run status the store has. A commit writes the status when it
   * changed, so a resumed run is stored as running while its steps run.
   */
  #storedStatus: RunStatus
  /**
   * The run's flags as the store has them, as JSON. A commit writes the flags
   * when they changed.
   */
  #storedFlags: string
  /**
   * A timer the next commit deletes, see `ResumeOptions.completeTimer`.
   */
  #timerToComplete?: { id: string; generation: number }
  #timerCompleted = false
  #lost = false
  #writeFailed = false
  /**
   * An error of the executor's own, such as a failed commit, while it ran a
   * step: the run stops, and the step does not fail.
   */
  #stepRunnerError?: unknown
  /**
   * Handlers of steps that timed out but still run. A step is compensated
   * once its handler returned, or after as long again as the timeout.
   */
  #lateHandlers = new Map<number, Promise<StepResult | undefined>>()
  #parentCompletion?: CompletionResult

  constructor(
    readonly runtime: ExecutorRuntime,
    readonly compiled: CompiledWorkflow,
    readonly state: RunState,
    lease: Lease | null,
    locals: Record<string, unknown>,
    options: { resumed?: boolean; storeNow?: Date } = {}
  ) {
    this.runId = state.run.id
    this.#lease = lease
    this.#locals = locals
    this.#cancelRequested = !!state.run.cancelRequestedAt
    this.#storedErrorCount = state.errors.length
    this.#storedStatus = state.run.status
    this.#storedFlags = JSON.stringify(state.flags)
    const { deadlineAt, createdAt } = state.run
    this.timeoutMs = deadlineAt
      ? new Date(deadlineAt).getTime() - new Date(createdAt).getTime()
      : 0
    this.#resumed = !!options.resumed
    this.#storeClockOffsetMs = options.storeNow
      ? options.storeNow.getTime() - runtime.clock.now()
      : 0
  }

  get durability() {
    return this.state.run.durability
  }

  get lease(): Lease | null {
    return this.#lease
  }

  get locals(): Record<string, unknown> {
    return this.#locals
  }

  get resultValue(): unknown {
    return this.#resultValue
  }

  get resultError(): unknown {
    return this.#resultError
  }

  get cancelRequested(): boolean {
    return this.#cancelRequested
  }

  get timedOut(): boolean {
    return this.#timedOut
  }

  /**
   * Whether a commit deleted the timer `ResumeOptions.completeTimer` named.
   */
  get timerCompleted(): boolean {
    return this.#timerCompleted
  }

  /**
   * Set when another process took the run over and this one must stop.
   */
  get lost(): boolean {
    return this.#lost
  }

  /**
   * Set when a commit failed for another reason than a lost lease.
   */
  get writeFailed(): boolean {
    return this.#writeFailed
  }

  /**
   * Whether the final commit completed the parent's step, for a child that
   * completes one.
   */
  get parentCompletion(): CompletionResult | undefined {
    return this.#parentCompletion
  }

  get stored() {
    return this.durability !== "none"
  }

  /**
   * Set once the executor committed to parking: it no longer reacts to a run
   * timeout, so the timeout must wait until it detached.
   */
  get parking() {
    return this.#parking
  }

  /**
   * True when the run parked solely to wait for an automatic retry timer
   * (invoke or compensation), with no async or manual-retry steps waiting.
   */
  get parkedForAutoRetry(): boolean {
    if (this.#parking && this.state.status === "compensating") {
      return true
    }
    return (
      this.state.status === "waiting" &&
      waitingOn(
        this.compiled,
        this.state.steps.map((step, index) => ({ status: step.status, index }))
      ) === "retrying"
    )
  }

  abort() {
    this.#aborted = true
    for (const controller of this.#running.values()) {
      controller.abort()
    }
    for (const controller of this.#compensating) {
      controller.abort()
    }
    this.#abortAsyncHandlers()
    this.#wake?.()
  }

  notify() {
    this.#externalPending = true
    this.#wake?.()
  }

  requestTimeout() {
    if (!this.#timedOut) {
      this.#markTimedOut()
      for (const controller of this.#running.values()) {
        controller.abort()
      }
      this.#abortAsyncHandlers()
      this.#wake?.()
    }
  }

  /**
   * Readies a run taken over from the store before `execute` continues it.
   */
  prepareResume(options: ResumeOptions) {
    if (options.missingSteps.length) {
      this.#failDefinitionMismatch(options.missingSteps)
    } else {
      // Steps that were running are compensated if the run stops, not re-run.
      const stops =
        this.#cancelRequested ||
        this.#deadlinePassed() ||
        this.state.steps.some((_, index) => this.state.failsRun(index))
      if (!stops) {
        this.#recoverInterruptedSteps(options.stepsWithChildren)
      }
      this.#recoverStoredFailures()
      this.#recoverPendingFailures()
      if (options.retryStepId) {
        this.retryScheduledStep(options.retryStepId)
      }
    }
    if (options.completeTimer) {
      this.#timerToComplete = options.completeTimer
    }
  }

  /**
   * Ends a run that cannot be continued as failed, in its final commit.
   */
  async fail(error: Error, flags: Partial<RunFlags> = {}) {
    this.#recordRunError(error)
    Object.assign(this.state.flags, flags)
    await this.#finish("failed")
  }

  #recordRunError(error: Error) {
    this.state.addRunError(error)
    this.runtime.logger.error(
      `Run ${this.runId} of workflow "${this.compiled.id}" failed`,
      error
    )
  }

  /**
   * A step stored as `running` was interrupted: its instance stopped before it
   * recorded the outcome. That counts as a failed attempt, so the step runs
   * again only while it has retries left, or when the child run its attempt
   * started goes on. In a compensating run it is compensated.
   */
  #recoverInterruptedSteps(stepsWithChildren?: ReadonlySet<string>) {
    if (this.state.status === "compensating") {
      return
    }
    this.state.steps.forEach((step, index) => {
      if (step.status !== "running") {
        return
      }
      const node = this.compiled.steps[index]
      const interruptions = {
        ...(this.state.flags.interruptions ?? {}),
        [node.id]: (this.state.flags.interruptions?.[node.id] ?? 0) + 1,
      }
      this.state.flags.interruptions = interruptions
      if (
        step.attempt <= (node.options.maxRetries ?? 0) ||
        stepsWithChildren?.has(node.id)
      ) {
        // What the interrupted attempt left behind, such as the messages an
        // async step wrote as it emitted them, goes as for an attempt that
        // failed.
        this.#dropAttempt(index, step.attempt)
        this.state.clearOwner(index)
        this.state.setStepStatus(index, "pending")
        return
      }
      this.#applyPermanentFailure(index, {
        kind: "failure",
        error: new StepInterruptedError(node.id, interruptions[node.id]),
        permanent: true,
      })
    })
  }

  /**
   * Compensates a resumed run whose stored steps the registered definition no
   * longer has.
   */
  #failDefinitionMismatch(missing: string[]) {
    if (this.state.flags.definitionMismatch) {
      return
    }
    this.#recordRunError(new DefinitionMismatchError(this.compiled.id, missing))
    this.state.flags.definitionMismatch = true
    this.#markCompensating()
  }

  /**
   * Moves a step whose retry is due to its next attempt. Does nothing if it
   * already moved on.
   */
  retryScheduledStep(stepId: string) {
    const index = this.compiled.indexById.get(stepId)
    if (
      index === undefined ||
      this.state.steps[index].status !== "retry_scheduled"
    ) {
      return
    }
    this.state.clearPendingFailure(index)
    this.state.setStepStatus(index, "pending")
  }

  /**
   * A step stored as failed for good that the run does not move past means
   * the run compensates. It is only in memory until the commit that starts
   * compensating, which an instance may not have written before it stopped.
   */
  #recoverStoredFailures() {
    if (this.state.status === "compensating") {
      return
    }
    this.#failing ||= this.state.steps.some((_, index) =>
      this.state.failsRun(index)
    )
  }

  /**
   * Applies failures reported from outside while no executor held the run.
   */
  #recoverPendingFailures() {
    this.state.steps.forEach((step, index) => {
      if (!step.pendingFailure) {
        return
      }
      const latest = this.state.stepRecord(index)
      this.state.setStepStatus(index, "waiting")
      this.#applyStoredStep(index, latest)
    })
  }

  async execute(): Promise<void> {
    this.runtime.attach(this)
    // Whichever instance claims the run's timeout timer, the one driving the
    // run stops it at its deadline. A run that parks is timed out by the timer.
    const deadline = this.#localDeadline()
    const deadlineTimer =
      deadline === null
        ? undefined
        : this.runtime.clock.setTimeout(
            () => {
              if (!this.#parking) {
                this.requestTimeout()
              }
            },
            Math.max(0, deadline - this.runtime.clock.now())
          )

    try {
      const around = composeAround(this.runtime.extensions, "aroundRun", {
        run: this.state.run,
        locals: this.#locals,
      })
      await around(() => this.#drive())
    } catch (error) {
      if (error instanceof HandedOverOnShutdown) {
        return
      }
      if (!(error instanceof LeaseLostError)) {
        await this.#abandon()
        throw error
      }
      // Another process took the run over. Nothing this one did after losing
      // the lease was written; running steps finish but are not recorded.
      this.#lost = true
      this.#lease = null
      this.abort()
    } finally {
      if (deadlineTimer) {
        this.runtime.clock.clearTimeout(deadlineTimer)
      }
      this.runtime.detach(this)
    }
  }

  /**
   * Gives the run up after an unexpected error, so it is not stuck behind a
   * lease that heartbeats keep renewing: a resume timer picks it up later.
   * An earlier resume timer, such as the one being handled, is kept with its
   * claim, which delays a run that keeps failing. Running handlers are
   * aborted and waited for first, so the run's next holder doesn't run them
   * again while they still run.
   */
  async #abandon() {
    for (const controller of this.#running.values()) {
      controller.abort()
    }
    while (this.#running.size) {
      await new Promise<void>((resolve) => {
        this.#wake = () => {
          this.#wake = null
          resolve()
        }
      })
    }
    const lease = this.#lease
    if (!lease) {
      return
    }
    this.#lease = null
    const { store, logger } = this.runtime
    // Independent, so that a released lease alone still lets the reaper
    // recover the run.
    await Promise.all([
      store
        .scheduleTimers([resumeTimer(this.#runRef, RESUME_AFTER_ERROR_MS)], {
          onlyEarlier: true,
        })
        .catch((error) =>
          logger.error(`Failed to schedule run ${this.runId} to resume`, error)
        ),
      store
        .releaseLease(lease)
        .catch((error) =>
          logger.error(
            `Failed to release the lease of run ${this.runId}`,
            error
          )
        ),
    ])
  }

  get #runRef() {
    const run = this.state.run
    return {
      id: run.id,
      workflowId: run.workflowId,
      definitionHash: run.definitionHash,
    }
  }

  async #drive(): Promise<void> {
    for (;;) {
      this.#throwStepRunnerError()
      if (this.#externalPending) {
        await this.#applyExternal()
      }

      if (this.#deadlinePassed() && !this.#timedOut) {
        this.#markTimedOut()
      }

      if (this.state.status === "compensating") {
        await this.#compensate()
        return
      }

      if (this.state.status === "succeeded") {
        // A retained, finished run that is being cancelled.
        if (this.#cancelRequested) {
          await this.#beginCompensation()
          continue
        }
        return
      }

      if (this.#timedOut || this.#cancelRequested) {
        await this.#stopInvoking()
        await this.#beginCompensation()
        continue
      }

      if (this.state.status === "waiting") {
        this.state.setRunStatus("running")
      }

      // Settled steps are stored with the attempts they make ready.
      if (this.#failing) {
        await this.#flush()
      } else {
        await this.#launchReady()
      }
      // A retry's commit may have failed during the flush above.
      this.#throwStepRunnerError()

      if (this.#running.size === 0 && this.#settled.length === 0) {
        if (this.#externalPending) {
          continue
        }
        if (this.#failing) {
          await this.#beginCompensation()
          continue
        }
        if (this.state.allResolved) {
          await this.#finishSuccess()
          return
        }
        // Another process may have completed a step while this one ran.
        if (this.durability === "full" && !this.#checkedBeforePark) {
          this.#checkedBeforePark = true
          // Children complete steps the store shows as waiting.
          await this.#flush()
          await this.runtime.childRuns.settleFinished(this.state)
          if (await this.#applyExternal()) {
            continue
          }
        }
        if (await this.#park()) {
          return
        }
        continue
      }

      await this.#nextSettlement()
      this.#processSettlements()
      this.#checkedBeforePark = false
    }
  }

  /**
   * Every step's attempt is written in one commit before any of their handlers
   * start, so a stored run always shows the attempts that may have had an
   * effect. Handlers then start in declaration order.
   */
  async #launchReady() {
    const ready: number[] = []
    for (const index of this.state.takeReady()) {
      if (this.#running.has(index)) {
        continue
      }
      if (this.compiled.steps[index].options.async) {
        // Servers leave async steps to workers.
        if (this.runtime.mode === "server") {
          this.#handOff = true
          continue
        }
        this.#prepareAsync(index)
      } else {
        this.#running.set(index, new AbortController())
        this.#beginAttempt(index)
      }
      ready.push(index)
    }
    // With nothing running, the run finishes, parks or compensates next, and
    // that commit stores the settled steps.
    if (ready.length || this.#running.size) {
      try {
        await this.#flush()
      } catch (error) {
        // The commit may have been written: the async steps it parked are
        // recovered as unstarted, since their handlers never start.
        for (const index of ready) {
          if (this.compiled.steps[index].options.async) {
            this.runtime.asyncAttempts.release(this.#attemptRef(index))
          } else {
            this.#running.delete(index)
          }
        }
        throw error
      }
    }
    for (const index of ready) {
      if (this.compiled.steps[index].options.async) {
        this.#startAsync(index)
      } else {
        this.#launchSync(index)
      }
    }
  }

  #launchSync(index: number) {
    void this.#runSync(index).then(
      (settlement) => {
        this.#running.delete(index)
        this.#settled.push({ index, ...settlement } as Settlement)
        this.#wake?.()
      },
      (error) => {
        this.#running.delete(index)
        this.#stepRunnerError ??= error
        this.#wake?.()
      }
    )
  }

  async #runSync(index: number): Promise<SettlementBody> {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]
    const maxRetries = node.options.maxRetries ?? 0

    for (let first = true; ; first = false) {
      // The first attempt was begun and stored with the steps launched with
      // it. A retry is stored before its handler runs.
      let controller = this.#running.get(index)!
      if (!first) {
        controller = new AbortController()
        this.#running.set(index, controller)
        this.#beginAttempt(index)
        await this.#flush()
      }

      const outcome = await invokeOnce(this.#invokeRequest(index, controller))
      if (outcome.kind !== "failure") {
        return outcome
      }

      const stopping = this.#timedOut || this.#cancelRequested || this.#lost
      if (this.#aborted && this.stored && !stopping) {
        throw new HandedOverOnShutdown()
      }
      const exhausted = step.attempt > maxRetries
      if (outcome.permanent || exhausted || stopping || this.#aborted) {
        return { ...outcome, permanent: true }
      }
      this.#dropAttempt(index, step.attempt)

      if (node.options.autoRetry === false) {
        return { kind: "retry_scheduled", error: outcome.error }
      }

      const interval = node.options.retryIntervalMs
      if (interval && interval > 0) {
        // Release the lease and concurrency slot while waiting for the retry
        // delay; any worker resumes the run once the durable retry timer fires.
        if (this.stored) {
          return {
            kind: "retry_scheduled",
            error: outcome.error,
            retryAfterMs: interval,
          }
        }
        await sleep(this.runtime.clock, interval, controller.signal)
        if (
          this.#timedOut ||
          this.#cancelRequested ||
          this.#lost ||
          this.#aborted
        ) {
          return { ...outcome, permanent: true }
        }
      }
    }
  }

  /**
   * An attempt that is tried again leaves no messages behind.
   */
  #dropAttempt(index: number, attempt: number) {
    this.runtime.outbox?.attemptRetried(
      this.state.run,
      this.state.stepId(index),
      attempt
    )
  }

  #beginAttempt(index: number) {
    this.state.beginAttempt(index, new Date(this.runtime.clock.now()))
    this.#emit("stepStarted", {
      stepId: this.state.stepId(index),
      action: "invoke",
      attempt: this.state.steps[index].attempt,
    })
  }

  /**
   * Async handlers run outside the executor: their step timeout is a stored
   * timer and a run timeout does not reach them.
   */
  #invokeRequest(
    index: number,
    controller: AbortController,
    async = false
  ): InvokeRequest {
    const node = this.compiled.steps[index]
    const ctx = this.#context(index, "invoke", controller.signal)
    return {
      ctx,
      controller,
      clock: this.runtime.clock,
      timeoutMs: async ? undefined : node.options.timeoutMs,
      handler: node.invoke,
      call: (fn) => this.#callHandler(ctx, fn),
      runTimedOut: () =>
        !async && this.#timedOut
          ? new RunTimeoutError(this.compiled.id, this.timeoutMs)
          : undefined,
    }
  }

  /**
   * Async steps are `waiting` before their handler starts, so an outside
   * completion can arrive at any time. A handler that resolves with an output
   * completes the step in the background.
   */
  #prepareAsync(index: number) {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]
    // Recovery re-runs the step if this instance dies before its handler
    // returns.
    this.state.beginAttempt(
      index,
      new Date(this.runtime.clock.now()),
      this.runtime.instanceId
    )
    this.runtime.asyncAttempts.claim(this.#attemptRef(index))
    if (node.options.timeoutMs) {
      this.#pendingTimers.push(
        stepTimeoutTimer(
          this.#runRef,
          node.id,
          step.attempt,
          node.options.timeoutMs
        )
      )
    }
  }

  #startAsync(index: number) {
    const node = this.compiled.steps[index]
    const attempt = this.state.steps[index].attempt
    this.#emit("stepStarted", { stepId: node.id, action: "invoke", attempt })
    this.#emit("stepWaiting", { stepId: node.id, action: "invoke", attempt })

    const controller = new AbortController()
    const ref = this.#attemptRef(index)
    const invoked = invokeOnce(this.#invokeRequest(index, controller, true))
    this.runtime.asyncAttempts.start(ref, {
      controller,
      returned: invoked.catch(() => undefined),
    })

    void invoked
      .then((outcome) =>
        this.runtime.completeFromBackground(this, index, attempt, outcome)
      )
      .catch((error) =>
        this.runtime.logger.error(
          `Failed to complete step "${node.id}" of run ${this.runId}`,
          error
        )
      )
      .finally(() => this.runtime.asyncAttempts.release(ref))
  }

  #attemptRef(index: number) {
    return {
      runId: this.runId,
      stepId: this.compiled.steps[index].id,
      attempt: this.state.steps[index].attempt,
    }
  }

  #abortAsyncHandlers() {
    this.runtime.asyncAttempts.abort(this.runId)
  }

  /**
   * Resolves when a step settles, or, unless only steps count, when something
   * outside needs handling. Waiting for steps only matters once the run is
   * stopping: a timeout would otherwise resolve this at once, forever.
   */
  #nextSettlement(stepsOnly = false): Promise<void> {
    if (
      this.#settled.length ||
      this.#stepRunnerError !== undefined ||
      (!stepsOnly && (this.#externalPending || this.#timedOut))
    ) {
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      this.#wake = () => {
        this.#wake = null
        resolve()
      }
    })
  }

  #throwStepRunnerError() {
    if (this.#stepRunnerError !== undefined) {
      throw this.#stepRunnerError
    }
  }

  #processSettlements() {
    this.#throwStepRunnerError()
    const settled = this.#settled
    this.#settled = []
    for (const settlement of settled) {
      this.#apply(settlement)
    }
  }

  #apply(settlement: Settlement) {
    const { index } = settlement
    const stepId = this.state.stepId(index)
    const step = this.state.steps[index]
    this.state.setFinishedAt(index, new Date(this.runtime.clock.now()))

    switch (settlement.kind) {
      case "output": {
        const unstorable = this.stored
          ? unstorableOutput(
              stepId,
              settlement,
              this.runtime.maxStepOutputBytes
            )
          : undefined
        if (unstorable) {
          // Its compensation still gets the input it can be given.
          const compensateInput = unstorableOutput(
            stepId,
            {
              output: settlement.compensateInput,
              compensateInput: settlement.compensateInput,
            },
            this.runtime.maxStepOutputBytes
          )
            ? undefined
            : { output: undefined, compensateInput: settlement.compensateInput }
          this.#applyPermanentFailure(index, {
            kind: "failure",
            error: unstorable,
            permanent: true,
            partial: compensateInput,
          })
          return
        }
        this.state.succeed(index, settlement.output, settlement.compensateInput)
        this.#emit("stepSucceeded", {
          stepId,
          action: "invoke",
          attempt: step.attempt,
          output: settlement.output,
        })
        this.state.resolve(index)
        return
      }
      case "skip":
        this.state.skip(index, "condition")
        this.state.flags.hasSkippedSteps = true
        this.#emit("stepSkipped", {
          stepId,
          action: "invoke",
          attempt: step.attempt,
        })
        this.state.resolve(index)
        return
      case "wait":
        if (!this.stored) {
          this.#applyPermanentFailure(index, {
            kind: "failure",
            error: new WorkflowEngineError(
              `Step "${stepId}" of workflow "${this.compiled.id}" waits, but the run is not stored (durability "none") and could never resume`
            ),
            permanent: true,
          })
          return
        }
        this.state.setStepStatus(index, "waiting")
        this.#emit("stepWaiting", {
          stepId,
          action: "invoke",
          attempt: step.attempt,
        })
        return
      case "retry_scheduled":
        this.#scheduleRetry(
          index,
          serializeError(settlement.error),
          settlement.retryAfterMs
        )
        return
      case "failure":
        this.#applyPermanentFailure(index, settlement)
        return
    }
  }

  /**
   * The step's next attempt waits for its retry timer, or without a delay for
   * an explicit retry.
   */
  #scheduleRetry(
    index: number,
    error: StepError | null | undefined,
    delayMs?: number
  ) {
    this.state.scheduleRetry(index, error)
    if (delayMs !== undefined) {
      this.#pendingTimers.push(
        retryTimer(this.#runRef, this.state.stepId(index), delayMs)
      )
    }
  }

  #applyPermanentFailure(
    index: number,
    failure: Extract<InvokeOutcome, { kind: "failure" }>
  ) {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]

    this.state.setStepStatus(index, failure.timedOut ? "timed_out" : "failed")
    this.state.clearPendingFailure(index)
    if (failure.late) {
      this.#lateHandlers.set(index, failure.late)
    }
    if (failure.partial) {
      this.state.setOutput(
        index,
        failure.partial.output,
        failure.partial.compensateInput
      )
    }
    this.state.addError(index, "invoke", failure.error)
    this.#emit("stepFailed", {
      stepId: node.id,
      action: "invoke",
      attempt: step.attempt,
      error: failure.error,
    })

    if (this.#timedOut || this.#cancelRequested) {
      this.#failing = true
      return
    }

    const { continueOnPermanentFailure, skipOnPermanentFailure } = node.options

    if (continueOnPermanentFailure) {
      this.state.flags.hasFailedSteps = true
      this.state.resolve(index)
      return
    }

    if (skipOnPermanentFailure) {
      this.state.flags.hasFailedSteps = true
      this.#skipDescendants(index, skipOnPermanentFailure)
      return
    }

    this.#failing = true
  }

  #skipDescendants(index: number, target: true | string) {
    const descendants = this.state.descendants(index)
    if (typeof target === "string") {
      const targetIndex = this.compiled.indexById.get(target)!
      descendants.delete(targetIndex)
      for (const kept of this.state.descendants(targetIndex)) {
        descendants.delete(kept)
      }
    }

    this.state.resolve(index)
    const skipped = new Set([index])
    const ordered = [...descendants].sort((a, b) => a - b)
    for (const descendant of ordered) {
      if (this.state.steps[descendant].status !== "pending") {
        continue
      }
      // A step that also depends on another branch, after a parallel block,
      // still runs.
      if (
        !this.compiled.dependencies[descendant].every((dependency) =>
          skipped.has(dependency)
        )
      ) {
        continue
      }
      skipped.add(descendant)
      this.state.skip(descendant, "failure")
      this.state.flags.hasSkippedOnFailureSteps = true
      this.#emit("stepSkipped", {
        stepId: this.state.stepId(descendant),
        action: "invoke",
      })
      this.state.resolve(descendant)
    }
  }

  /**
   * Reads completions, retries and cancel requests that arrived from outside.
   * Returns whether anything changed.
   */
  async #applyExternal(): Promise<boolean> {
    this.#externalPending = false
    if (!this.stored) {
      return false
    }

    const record = await this.runtime.store.loadRun(this.runId, { steps: true })
    if (!record) {
      return false
    }
    let changed = false
    if (record.cancelRequestedAt && !this.#cancelRequested) {
      this.#cancelRequested = true
      changed = true
    }

    const stored = new Map((record.steps ?? []).map((s) => [s.stepId, s]))
    this.state.steps.forEach((step, index) => {
      if (step.status !== "waiting" && step.status !== "retry_scheduled") {
        return
      }
      const latest = stored.get(this.state.stepId(index))
      if (!latest || latest.status === step.status) {
        return
      }
      // A failure this executor already turned into a scheduled retry.
      if (
        step.status === "retry_scheduled" &&
        (latest.status === "failed" || latest.status === "timed_out")
      ) {
        return
      }
      this.#applyStoredStep(index, latest)
      changed = true
    })
    return changed
  }

  #applyStoredStep(index: number, latest: StepRecord) {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]
    this.state.setFinishedAt(
      index,
      latest.finishedAt ?? new Date(this.runtime.clock.now())
    )

    switch (latest.status) {
      case "succeeded":
        this.#apply({
          index,
          kind: "output",
          output: latest.output,
          compensateInput: latest.compensateInput,
        })
        return
      case "skipped":
        this.#apply({ index, kind: "skip" })
        return
      case "pending":
        this.state.setStepStatus(index, "pending")
        this.state.clearPendingFailure(index)
        return
      case "failed":
      case "timed_out": {
        const error = deserializeError(
          latest.error ?? { message: "Unknown error" }
        )
        const permanent =
          !!latest.pendingFailure?.permanent ||
          latest.status === "timed_out" ||
          step.attempt > (node.options.maxRetries ?? 0)

        if (!permanent) {
          this.#dropAttempt(index, step.attempt)
          this.state.clearPendingFailure(index)
          // Without auto-retry the step waits for an explicit retry.
          this.#scheduleRetry(
            index,
            latest.error,
            node.options.autoRetry !== false
              ? (node.options.retryIntervalMs ?? 0)
              : undefined
          )
          return
        }

        this.#applyPermanentFailure(index, {
          kind: "failure",
          error,
          permanent: true,
          timedOut: latest.status === "timed_out",
          partial:
            latest.compensateInput !== undefined
              ? {
                  output: latest.output,
                  compensateInput: latest.compensateInput,
                }
              : undefined,
        })
        return
      }
    }
  }

  /**
   * Cancel and run timeout: abort running steps, wait for them, and mark
   * waiting steps as failed when the run timed out.
   */
  async #stopInvoking() {
    for (const controller of this.#running.values()) {
      controller.abort()
    }
    this.#abortAsyncHandlers()
    while (this.#running.size) {
      await this.#nextSettlement(true)
      this.#processSettlements()
    }
    this.#processSettlements()

    if (this.#timedOut) {
      const error = new RunTimeoutError(this.compiled.id, this.timeoutMs)
      this.state.flags.timedOut = true
      let recorded = false
      this.state.steps.forEach((step, index) => {
        if (step.status === "waiting" || step.status === "retry_scheduled") {
          this.state.setStepStatus(index, "failed")
          this.state.addError(index, "invoke", error)
          recorded = true
        } else if (
          this.#inFlightAtTimeout.has(index) &&
          step.status === "succeeded"
        ) {
          this.state.addError(index, "invoke", error)
          recorded = true
        }
      })
      if (!recorded && !this.state.errors.length) {
        let last = 0
        this.state.steps.forEach((step, index) => {
          if (step.status !== "pending") {
            last = index
          }
        })
        this.state.addError(last, "invoke", error)
      }
      this.#emit("runTimedOut", {})
    }
  }

  async #beginCompensation() {
    this.#markCompensating()
    this.#emit("compensationStarted", {})
    await this.#flush({ status: "compensating" })
    await this.#adoptOutsideOutputs()
  }

  /**
   * A step completed from outside before the commit that started compensating
   * keeps its stored output, which its compensation gets.
   */
  async #adoptOutsideOutputs() {
    if (this.durability !== "full" || !this.#lease) {
      return
    }
    const unknown = this.state.steps.filter(
      (step) =>
        !step.hasOutput &&
        (step.status === "compensating" || step.status === "failed")
    )
    if (!unknown.length) {
      return
    }
    const record = await this.runtime.store.loadRun(this.runId, { steps: true })
    for (const latest of record?.steps ?? []) {
      const index = this.compiled.indexById.get(latest.stepId)
      if (index === undefined) {
        continue
      }
      const step = this.state.steps[index]
      if (
        !step.hasOutput &&
        latest.attempt === step.attempt &&
        ("output" in latest || "compensateInput" in latest)
      ) {
        this.state.setOutput(index, latest.output, latest.compensateInput)
      }
    }
  }

  /**
   * Steps that may have had an effect are compensated, and the commit that
   * starts compensating stops outside completions of them.
   */
  #markCompensating() {
    this.#abortAsyncHandlers()
    this.state.steps.forEach((step, index) => {
      if (step.status === "waiting" || step.status === "retry_scheduled") {
        this.state.setStepStatus(index, "compensating")
      }
    })
    if (this.state.status !== "compensating") {
      this.state.setRunStatus("compensating")
    }
  }

  async #compensate() {
    const outcome = await this.#compensateSteps()
    if (outcome === "parked") {
      await this.#parkCompensation()
      return
    }
    // As today, callers get whatever part of the result can still be resolved.
    await this.#resolveResult()
    const failed =
      this.state.hasStatus("compensation_failed") ||
      !!this.state.flags.definitionMismatch
    const status: RunStatus = failed
      ? "failed"
      : this.#cancelRequested && !this.#timedOut
        ? "cancelled"
        : "compensated"
    await this.#finish(status)
  }

  /**
   * Compensates the steps that ran, deepest first. Steps at the same depth have
   * no dependency between them and are compensated in parallel. Each step
   * flushes as soon as it settles, and retry delays park the run so the lease
   * and concurrency slot are released until the retry timer fires.
   */
  async #compensateSteps(): Promise<"done" | "parked"> {
    const byDepth = new Map<number, number[]>()
    this.state.steps.forEach((step, index) => {
      if (COMPENSATE_FROM.has(step.status)) {
        const depth = this.compiled.depth[index]
        byDepth.set(depth, [...(byDepth.get(depth) ?? []), index])
      }
    })
    const depths = [...byDepth.keys()].sort((a, b) => b - a)
    for (const depth of depths) {
      const outcomes = await Promise.all(
        byDepth.get(depth)!.map((index) => this.#compensateStep(index))
      )
      if (outcomes.includes("parked")) {
        return "parked"
      }
    }
    return "done"
  }

  async #compensateStep(index: number): Promise<"done" | "parked"> {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]

    if (step.owner && (await this.#handlerStillRuns(index))) {
      return "parked"
    }
    const late = this.#lateHandlers.get(index)
    if (late) {
      this.#lateHandlers.delete(index)
      // The handler gets as long again as the timeout that stopped it.
      let result: StepResult | undefined
      await waitAtMost(
        this.runtime.clock,
        late.then((returned) => (result = returned)),
        node.options.timeoutMs ?? this.timeoutMs
      )
      if (result?.kind === "output") {
        this.#adoptOutput(index, result)
      }
    }

    if (node.options.nested && this.stored) {
      await this.runtime.childRuns.cancel(this.runId, node.id)
    }

    if (!node.compensate) {
      this.state.setStepStatus(index, "compensated")
      this.runtime.outbox?.stepCompensated(this.state.run, node.id)
      await this.#flush()
      return "done"
    }

    this.state.setStepStatus(index, "compensating")
    const policy = node.options.compensation
    const maxRetries = policy?.maxRetries ?? node.options.maxRetries ?? 0
    const compensateInput = step.hasOutput ? step.compensateInput : undefined
    const startAttempt =
      (this.state.flags.compensationAttempts?.[node.id] ?? 0) + 1

    for (let attempt = startAttempt; ; attempt++) {
      const controller = new AbortController()
      if (this.#aborted || this.#lost) {
        controller.abort()
      }
      this.#compensating.add(controller)
      const ctx = {
        ...this.#context(index, "compensate", controller.signal),
        attempt,
      }
      const outcome = await invokeOnce({
        ctx,
        controller,
        clock: this.runtime.clock,
        timeoutMs: node.options.timeoutMs,
        handler: () => node.compensate!(compensateInput, ctx),
        call: (fn) => this.#callHandler(ctx, fn),
        runTimedOut: () => undefined,
      })
      this.#compensating.delete(controller)

      if (outcome.kind !== "failure") {
        this.state.setStepStatus(index, "compensated")
        this.runtime.outbox?.stepCompensated(this.state.run, node.id)
        this.#emit("stepCompensated", {
          stepId: node.id,
          action: "compensate",
          attempt,
        })
        await this.#flush()
        return "done"
      }

      // A compensation is retried whatever the error says.
      if (attempt > maxRetries || this.#lost || this.#aborted) {
        this.state.setStepStatus(index, "compensation_failed")
        this.state.addError(index, "compensate", outcome.error)
        this.#emit("stepCompensationFailed", {
          stepId: node.id,
          action: "compensate",
          attempt,
          error: outcome.error,
        })
        await this.#flush()
        return "done"
      }
      const interval = policy?.retryIntervalMs ?? node.options.retryIntervalMs
      if (interval && interval > 0) {
        if (this.stored) {
          this.state.flags.compensationAttempts = {
            ...(this.state.flags.compensationAttempts ?? {}),
            [node.id]: attempt,
          }
          this.state.markDirty(index)
          this.#pendingTimers.push(resumeTimer(this.#runRef, interval))
          await this.#flush()
          return "parked"
        }
        await sleep(this.runtime.clock, interval, controller.signal)
      }
    }
  }

  /**
   * Whether the async handler of a step about to be compensated may still
   * run, and have an effect after a compensation that ran first. One running
   * here was aborted and is waited for. One on another instance continues the
   * run when it returns, and the run parks until then: the resume written
   * first is only a fallback, and a handler that returns after the check
   * writes an earlier one.
   */
  async #handlerStillRuns(index: number): Promise<boolean> {
    const node = this.compiled.steps[index]
    const step = this.state.steps[index]
    const local = this.runtime.asyncAttempts.handler(
      this.runId,
      node.id,
      step.attempt
    )
    if (local) {
      const returned = await local.returned
      const outcome = returned && backgroundOutcome(node.options, returned)
      if (outcome?.kind === "output") {
        this.#adoptOutput(index, outcome)
      }
    } else if (this.stored) {
      // A handler that returned since wrote its output with the step.
      const remote = step.owner !== this.runtime.instanceId
      if (remote) {
        this.#pendingTimers.push(
          resumeTimer(this.#runRef, OWNER_WAIT_RESUME_MS)
        )
        await this.#flush()
      }
      const stored = await this.runtime.store.loadRun(this.runId, {
        steps: true,
      })
      const current = stored?.steps?.find((s) => s.stepId === node.id)
      if (current?.attempt === step.attempt) {
        if ("output" in current || "compensateInput" in current) {
          this.#adoptOutput(index, current)
        }
        if (remote && current.owner) {
          return true
        }
      }
    }
    this.state.clearOwner(index)
    return false
  }

  /**
   * Takes the output a step's handler returned after the run started
   * compensating, unless the step has one or it can't be stored.
   */
  #adoptOutput(
    index: number,
    outcome: Pick<StepRecord, "output" | "compensateInput">
  ) {
    const step = this.state.steps[index]
    if (
      step.hasOutput ||
      (this.stored &&
        unstorableOutput(
          this.state.stepId(index),
          outcome as { output: unknown; compensateInput: unknown },
          this.runtime.maxStepOutputBytes
        ))
    ) {
      return
    }
    this.state.setOutput(index, outcome.output, outcome.compensateInput)
  }

  async #parkCompensation() {
    await this.#parkAndDetach("compensating")
    if (this.runtime.mode === "server") {
      this.runtime.wakeWorkers()
    }
  }

  /**
   * Releases the run until a timer or something outside continues it.
   */
  async #parkAndDetach(status: "waiting" | "compensating") {
    this.#parking = true
    if (this.#lease) {
      await this.#flush({ status, releaseLease: true }, true)
      this.#lease = null
    }
    this.runtime.detach(this)
  }

  async #resolveResult() {
    const resolveResult = this.compiled.definition.result
    if (!resolveResult) {
      return
    }
    try {
      this.#resultValue = await runInScope(this.#scope(), () =>
        resolveResult({
          runId: this.runId,
          input: this.state.run.input,
          context: this.state.run.context,
          locals: this.#locals,
          results: this.state.results,
          memo: this.state.memo,
        })
      )
      this.#resultError = undefined
    } catch (error) {
      this.#resultError = error
    }
  }

  async #finishSuccess() {
    await this.#resolveResult()
    this.state.setRunStatus("succeeded")
    this.state.run.result = this.#resultValue
    await this.#finish("succeeded")
  }

  async #finish(status: RunStatus) {
    if (this.state.status !== status) {
      this.state.setRunStatus(status)
    }

    if (this.stored && this.#lease) {
      // A run whose compensation failed waits for an operator to retry it.
      const retained =
        !!this.state.run.retentionMs ||
        this.state.hasStatus("compensation_failed")
      const keepEphemeral =
        !retained &&
        (this.#resumed || this.#parking) &&
        this.runtime.ephemeralRetentionMs > 0
      const keep = retained || keepEphemeral
      const steps =
        this.durability === "summary"
          ? this.state.steps.map((_, index) => this.state.stepRecord(index))
          : this.state.takeDirtySteps()
      this.state.clearDirty()

      const completeParent = parentCompletion(
        { ...this.state.run, status },
        this.#resultValue,
        this.state.errors.find((e) => e.action === "invoke")?.cause
      )
      const result = await this.#commitFinal({
        ...outboxChanges(this.runtime.outbox, this.state.run, status),
        ...(completeParent ? { completeParent } : {}),
        status,
        result: status === "succeeded" ? this.#storableResult() : undefined,
        errors: this.state.storedErrors(),
        flags: this.state.flags,
        finished: true,
        steps: keep ? steps : [],
        delete: !keep,
        ...(keepEphemeral
          ? { retainForMs: this.runtime.ephemeralRetentionMs }
          : {}),
        releaseLease: true,
        deleteRunTimers: true,
      })
      this.#lease = null
      this.#parentCompletion = result.parentCompletion
      this.runtime.outbox?.finalCommitted({ ...this.state.run, status }, result)
    }

    await this.runtime.finished(this)
  }

  /**
   * A summary run's steps are only in its final commit: continuing the run
   * from the store after that commit failed could only fail it.
   */
  async #commitFinal(changes: RunChanges) {
    const retryDelaysMs = this.durability === "summary" ? [100, 500, 2_000] : []
    for (const delayMs of retryDelaysMs) {
      try {
        return await this.#commit(changes)
      } catch (error) {
        if (error instanceof LeaseLostError) {
          throw error
        }
        this.runtime.logger.warn(
          `The final commit of run ${this.runId} failed and is retried: ${error}`
        )
        await sleep(this.runtime.clock, delayMs)
      }
    }
    return this.#commit(changes)
  }

  /**
   * The run's result, unless it can't be stored: callers in this process
   * still get it.
   */
  #storableResult(): unknown {
    const size = serializedSize(this.#resultValue)
    if (!(size instanceof Error) && size <= this.runtime.maxStepOutputBytes) {
      return this.#resultValue
    }
    const reason = size instanceof Error ? size.message : `${size} bytes`
    this.runtime.logger.warn(
      `The result of run ${this.runId} of workflow "${this.compiled.id}" is not stored: ${reason}`
    )
    return undefined
  }

  /**
   * Nothing can make progress until something outside completes a step.
   * Returns false when the run timed out first and must not park.
   */
  async #park(): Promise<boolean> {
    if (this.#timedOut) {
      return false
    }
    // A retry that fell due while the run was about to park made a step ready.
    if (this.state.hasReady()) {
      return false
    }
    this.#parking = true
    // Callers of a run that stops at an async step get the result as far as it
    // can be resolved.
    await this.#resolveResult()
    if (this.#resultError) {
      const reason = (this.#resultError as Error)?.message ?? this.#resultError
      this.runtime.logger.warn(
        `The result of run ${this.runId} could not be resolved while it waits: ${reason}`
      )
    }
    this.#resultError = undefined
    this.state.setRunStatus("waiting")
    if (this.#handOff) {
      this.#pendingTimers.push(resumeTimer(this.#runRef, 0))
    }
    await this.#parkAndDetach("waiting")
    if (
      this.#handOff ||
      (this.runtime.mode === "server" && this.parkedForAutoRetry)
    ) {
      this.runtime.wakeWorkers()
    }
    // The run's timeout timer was stored when it started; now that the run
    // waits, whoever dispatches must check it when it is due.
    const deadline = this.#localDeadline()
    if (deadline !== null) {
      this.runtime.timersArmed([new Date(deadline)])
    }
    if (this.#externalPending) {
      this.runtime
        .continueRun(this.runId)
        .catch((error) =>
          this.runtime.logger.error(
            `Failed to continue run ${this.runId} after it parked`,
            error
          )
        )
    }
    return true
  }

  async #flush(extra: RunChanges = {}, force = false) {
    if ((this.durability !== "full" && !force) || !this.#lease) {
      this.state.clearDirty()
      return
    }
    const steps = this.state.takeDirtySteps()
    const timers = [
      ...new Map(this.#pendingTimers.splice(0).map((t) => [t.id, t])).values(),
    ]
    const memo = this.#storableMemo()
    extra = {
      ...outboxChanges(this.runtime.outbox, this.state.run),
      ...(memo ? { memo } : {}),
      ...extra,
    }
    if (!steps.length && !timers.length && !Object.keys(extra).length) {
      return
    }
    const storedErrorCount = this.#storedErrorCount
    const storedFlags = this.#storedFlags
    const errorsChanged = this.state.errors.length !== storedErrorCount
    this.#storedErrorCount = this.state.errors.length
    const flags = JSON.stringify(this.state.flags)
    const flagsChanged = flags !== storedFlags
    this.#storedFlags = flags
    let result: Awaited<ReturnType<Store["commit"]>>
    try {
      result = await this.#commit({
        ...(this.state.status !== this.#storedStatus
          ? { status: this.state.status }
          : {}),
        ...extra,
        steps,
        ...(errorsChanged ? { errors: this.state.storedErrors() } : {}),
        ...(flagsChanged ? { flags: this.state.flags } : {}),
        ...(timers.length ? { timers } : {}),
      })
    } catch (error) {
      // Whoever continues the run writes what this commit had.
      this.#storedErrorCount = storedErrorCount
      this.#storedFlags = storedFlags
      for (const step of steps) {
        this.state.markDirty(this.compiled.indexById.get(step.stepId)!)
      }
      this.#pendingTimers.unshift(...timers)
      throw error
    }
    if (result?.cancelRequested && !this.#cancelRequested) {
      this.#cancelRequested = true
    }
  }

  /**
   * Memo values resolved since the last commit. A value that cannot be stored
   * stays in this process only.
   */
  #storableMemo(): Record<string, unknown> | undefined {
    const entries = this.state.memo.takeUnsaved().filter(([, value]) => {
      const size = serializedSize(value)
      return !(size instanceof Error) && size <= this.runtime.maxStepOutputBytes
    })
    return entries.length ? Object.fromEntries(entries) : undefined
  }

  #commit(changes: RunChanges) {
    const lease = this.#lease!
    const completeTimer = this.#timerToComplete
    if (completeTimer) {
      this.#timerToComplete = undefined
      changes = { ...changes, completeTimer }
    }
    const next = this.#commitChain.then(() =>
      this.runtime.store.commit(lease, changes).then((result) => {
        if (changes.status) {
          this.#storedStatus = changes.status
        }
        if (completeTimer) {
          this.#timerCompleted = true
        }
        if (changes.timers?.length) {
          const now = this.runtime.clock.now()
          this.runtime.timersArmed(
            changes.timers.map((t) => new Date(now + t.delayMs))
          )
        }
        return result
      })
    )
    next.catch((error) => {
      if (!(error instanceof LeaseLostError)) {
        this.#writeFailed = true
      }
    })
    this.#commitChain = next.catch(() => undefined)
    return next
  }

  /**
   * The run's deadline on this instance's clock. The store decided it on its
   * own clock, which `storeNow` read when this executor got the run.
   */
  #localDeadline(): number | null {
    const deadline = this.state.run.deadlineAt
    return deadline
      ? new Date(deadline).getTime() - this.#storeClockOffsetMs
      : null
  }

  /**
   * Steps running when the run times out keep their results but carry the
   * timeout error.
   */
  #markTimedOut() {
    this.#timedOut = true
    this.#running.forEach((_, index) => this.#inFlightAtTimeout.add(index))
  }

  #deadlinePassed(): boolean {
    const deadline = this.#localDeadline()
    return deadline !== null && this.runtime.clock.now() >= deadline
  }

  #context(
    index: number,
    action: StepAction,
    signal: AbortSignal
  ): StepContext {
    const run = this.state.run
    const node = this.compiled.steps[index]
    const base = {
      workflowId: run.workflowId,
      transactionId: run.transactionId,
      stepId: node.id,
      action,
    }
    return {
      runId: run.id,
      ...base,
      attempt: this.state.steps[index].attempt,
      idempotencyKey: { ...base },
      signal,
      input: run.input,
      context: run.context,
      metadata: run.metadata,
      locals: this.#locals,
      results: this.state.results,
      memo: this.state.memo,
      parentRunId: run.parentRunId ?? undefined,
      parentStepId: run.parentStepId ?? undefined,
    }
  }

  #callHandler<T>(ctx: StepContext, fn: () => Promise<T>): Promise<T> {
    const around = composeAround(this.runtime.extensions, "aroundStep", {
      action: ctx.action,
      ctx,
    })
    const index = this.compiled.indexById.get(ctx.stepId)
    const async =
      index !== undefined && !!this.compiled.steps[index].options.async
    return runInScope(
      {
        ...this.#scope(),
        stepId: ctx.stepId,
        action: ctx.action,
        attempt: ctx.attempt,
        writesWithRun: ctx.action === "compensate" || !async,
      },
      () => around(fn)
    )
  }

  #scope() {
    const run = this.state.run
    return {
      engineId: this.runtime.engineId,
      runId: run.id,
      rootRunId: run.rootRunId ?? run.id,
      workflowId: run.workflowId,
      transactionId: run.transactionId,
      durability: run.durability,
      context: run.context,
    }
  }

  #emit(name: RunEventName, payload: Partial<RunEvent>) {
    const run = this.state.run
    this.runtime.emit({
      name,
      runId: run.id,
      workflowId: run.workflowId,
      transactionId: run.transactionId,
      status: this.state.status,
      snapshot: () => this.state.snapshot(),
      ...payload,
    })
  }
}
