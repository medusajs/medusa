import { CompiledWorkflow } from "../definition/compile"
import {
  RunStatus,
  StepAction,
  StepError,
  StepStatus,
} from "../definition/types"
import { deserializeError, serializeError } from "../serialization/serializer"
import { RunError, RunFlags, RunRecord, StepRecord } from "../store/store"
import { assertRunTransition, assertStepTransition } from "./transitions"

export type StepState = Omit<StepRecord, "stepId"> & { hasOutput: boolean }

export interface LiveRunError extends RunError {
  /**
   * The value the handler threw, when it was thrown in this process.
   */
  cause?: unknown
}

/**
 * The run's memo. A value set as a promise is kept once it resolves, so the
 * executor can store it with its next commit.
 */
export class RunMemo extends Map<string, unknown> {
  #unsaved = new Map<string, unknown>()

  constructor(stored?: Record<string, unknown> | null) {
    super()
    for (const [key, value] of Object.entries(stored ?? {})) {
      super.set(key, value)
    }
  }

  set(key: string, value: unknown) {
    super.set(key, value)
    Promise.resolve(value).then(
      (resolved) => {
        if (this.get(key) === value) {
          this.#unsaved.set(key, resolved)
        }
      },
      () => undefined
    )
    return this
  }

  takeUnsaved(): [string, unknown][] {
    const entries = [...this.#unsaved]
    this.#unsaved.clear()
    return entries
  }
}

/**
 * Whether the run goes on past a step that failed for good, given the step's
 * options. A run that timed out moves past no failure.
 */
export function movesPastFailure(
  options: CompiledWorkflow["steps"][number]["options"],
  flags: RunFlags
): boolean {
  return (
    !flags.timedOut &&
    (!!options.continueOnPermanentFailure || !!options.skipOnPermanentFailure)
  )
}

/**
 * What a waiting run's steps wait for: `blocked` when one waits for something
 * outside (an async completion or an explicit retry), `retrying` when only
 * automatic retries are scheduled, `idle` when no step waits.
 */
export function waitingOn(
  compiled: CompiledWorkflow,
  steps: Iterable<{ status: StepStatus; index?: number; stepId?: string }>
): "blocked" | "retrying" | "idle" {
  let retrying = false
  for (const step of steps) {
    if (step.status === "waiting") {
      return "blocked"
    }
    if (step.status === "retry_scheduled") {
      const index = step.index ?? compiled.indexById.get(step.stepId ?? "")
      if (
        index !== undefined &&
        compiled.steps[index].options.autoRetry === false
      ) {
        return "blocked"
      }
      retrying = true
    }
  }
  return retrying ? "retrying" : "idle"
}

/**
 * In-memory state of one run. Only the executor changes it, through these
 * methods, so every status change goes through the transition table.
 */
export class RunState {
  readonly results = new Map<string, unknown>()
  readonly memo: RunMemo
  readonly errors: LiveRunError[]
  flags: RunFlags
  #steps: StepState[]
  #status: RunStatus
  #dirty = new Set<number>()
  /**
   * Number of unresolved dependencies per step, for the invoke phase.
   */
  readonly remaining: number[]
  #resolved: boolean[]
  #unresolved: number
  /**
   * Candidates for `takeReady`, fed by the transitions that can make a step
   * ready. Checked again when taken.
   */
  #ready: number[] = []

  constructor(
    readonly compiled: CompiledWorkflow,
    public run: RunRecord
  ) {
    this.#status = run.status
    this.flags = { ...run.flags }
    this.memo = new RunMemo(run.memo)
    this.errors = (run.errors ?? []).map((error) => ({
      ...error,
      cause: deserializeError(error.error),
    }))

    const stored = new Map((run.steps ?? []).map((s) => [s.stepId, s]))
    this.#steps = compiled.steps.map((node) => {
      const record = stored.get(node.id)
      if (!record) {
        return { status: "pending", attempt: 0, hasOutput: false }
      }
      const { stepId, ...step } = record
      return {
        ...step,
        hasOutput: "output" in record || "compensateInput" in record,
      }
    })

    this.steps.forEach((step, index) => {
      if (this.#exposesOutput(index, step)) {
        this.results.set(compiled.steps[index].id, step.output)
      }
    })

    this.#resolved = this.steps.map((_, index) => this.#isResolved(index))
    this.#unresolved = this.#resolved.filter((resolved) => !resolved).length
    this.remaining = compiled.dependencies.map(
      (deps) => deps.filter((dep) => !this.#resolved[dep]).length
    )
    this.steps.forEach((step, index) => {
      if (step.status === "pending" && this.remaining[index] === 0) {
        this.#ready.push(index)
      }
    })
  }

  get steps(): ReadonlyArray<Readonly<StepState>> {
    return this.#steps
  }

  get status(): RunStatus {
    return this.#status
  }

  stepId(index: number): string {
    return this.compiled.steps[index].id
  }

  setRunStatus(status: RunStatus) {
    assertRunTransition(this.#status, status)
    this.#status = status
  }

  setStepStatus(index: number, status: StepStatus) {
    const step = this.#steps[index]
    assertStepTransition(this.stepId(index), step.status, status)
    step.status = status
    this.#dirty.add(index)
    if (status === "pending" && this.remaining[index] === 0) {
      this.#ready.push(index)
    }
  }

  /**
   * Starts the step's next attempt. An async step waits for the handler that
   * `owner` runs; others run.
   */
  beginAttempt(index: number, startedAt: Date, owner?: string) {
    const step = this.#steps[index]
    step.attempt++
    step.startedAt = startedAt
    if (owner) {
      step.owner = owner
      this.setStepStatus(index, "waiting")
      return
    }
    step.error = undefined
    this.setStepStatus(index, "running")
  }

  succeed(index: number, output: unknown, compensateInput: unknown) {
    this.setStepStatus(index, "succeeded")
    this.setOutput(index, output, compensateInput)
    this.#steps[index].error = null
  }

  skip(index: number, reason: "condition" | "failure") {
    this.setStepStatus(index, "skipped")
    this.#steps[index].skipReason = reason
  }

  scheduleRetry(index: number, error: StepError | null | undefined) {
    this.setStepStatus(index, "retry_scheduled")
    this.#steps[index].error = error
  }

  setFinishedAt(index: number, at: Date) {
    this.#steps[index].finishedAt = at
  }

  clearPendingFailure(index: number) {
    this.#steps[index].pendingFailure = null
  }

  /**
   * The step's async handler no longer runs anywhere.
   */
  clearOwner(index: number) {
    this.#steps[index].owner = null
    this.#dirty.add(index)
  }

  /**
   * Whether the step failed for good: a failure reported from outside but
   * not applied yet may still be retried.
   */
  failedForGood(index: number): boolean {
    const step = this.#steps[index]
    return (
      (step.status === "failed" || step.status === "timed_out") &&
      !step.pendingFailure
    )
  }

  /**
   * Whether the step failed for good and the run does not move past it.
   */
  failsRun(index: number): boolean {
    return (
      this.failedForGood(index) &&
      !movesPastFailure(this.compiled.steps[index].options, this.flags)
    )
  }

  /**
   * Whether dependents of this step may run in the invoke phase.
   */
  #isResolved(index: number): boolean {
    const step = this.#steps[index]
    if (step.status === "succeeded" || step.status === "skipped") {
      return true
    }
    return (
      this.failedForGood(index) &&
      movesPastFailure(this.compiled.steps[index].options, this.flags)
    )
  }

  /**
   * Marks the step resolved for the invoke phase and lowers the remaining
   * count of each dependent.
   */
  resolve(index: number): void {
    if (this.#resolved[index]) {
      return
    }
    this.#resolved[index] = true
    this.#unresolved--
    for (const dependent of this.compiled.dependents[index]) {
      this.remaining[dependent]--
      if (
        this.remaining[dependent] === 0 &&
        this.#steps[dependent].status === "pending"
      ) {
        this.#ready.push(dependent)
      }
    }
  }

  get allResolved(): boolean {
    return this.#unresolved === 0
  }

  hasReady(): boolean {
    return this.#ready.some((index) => this.#isReady(index))
  }

  /**
   * Pending steps whose dependencies are resolved, in declaration order.
   */
  takeReady(): number[] {
    const candidates = this.#ready
    this.#ready = []
    return [...new Set(candidates)]
      .filter((index) => this.#isReady(index))
      .sort((a, b) => a - b)
  }

  #isReady(index: number) {
    return (
      this.#steps[index].status === "pending" && this.remaining[index] === 0
    )
  }

  setOutput(index: number, output: unknown, compensateInput: unknown) {
    const step = this.#steps[index]
    const saveResponse = this.compiled.steps[index].options.saveResponse
    step.output = saveResponse === false ? undefined : output
    step.compensateInput = compensateInput
    step.hasOutput = true
    if (this.#exposesOutput(index, step)) {
      this.results.set(this.stepId(index), step.output)
    }
    this.#dirty.add(index)
  }

  addError(index: number, action: StepAction, cause: unknown) {
    const error = serializeError(cause)
    this.errors.push({ stepId: this.stepId(index), action, error, cause })
    if (action === "invoke") {
      this.#steps[index].error = error
    }
    this.#dirty.add(index)
  }

  /**
   * An error of the run itself rather than of one of its steps.
   */
  addRunError(cause: Error) {
    this.errors.push({
      stepId: "",
      action: "invoke",
      error: serializeError(cause),
      cause,
    })
  }

  descendants(index: number): Set<number> {
    const result = new Set<number>()
    const stack = [...this.compiled.dependents[index]]
    while (stack.length) {
      const next = stack.pop()!
      if (!result.has(next)) {
        result.add(next)
        stack.push(...this.compiled.dependents[next])
      }
    }
    return result
  }

  hasStatus(...statuses: StepStatus[]): boolean {
    return this.steps.some((step) => statuses.includes(step.status))
  }

  stepRecord(index: number): StepRecord {
    const step = this.#steps[index]
    const record: StepRecord = {
      stepId: this.stepId(index),
      status: step.status,
      attempt: step.attempt,
      error: step.error ?? null,
      skipReason: step.skipReason ?? null,
      pendingFailure: step.pendingFailure ?? null,
      startedAt: step.startedAt ?? null,
      finishedAt: step.finishedAt ?? null,
      owner: step.owner ?? null,
    }
    if (step.hasOutput) {
      record.output = step.output
      record.compensateInput = step.compensateInput
    }
    return record
  }

  /**
   * Steps changed since the last commit.
   */
  get dirty(): ReadonlySet<number> {
    return this.#dirty
  }

  markDirty(index: number) {
    this.#dirty.add(index)
  }

  clearDirty() {
    this.#dirty.clear()
  }

  takeDirtySteps(): StepRecord[] {
    const records = [...this.#dirty].map((index) => this.stepRecord(index))
    this.#dirty.clear()
    return records
  }

  storedErrors(): RunError[] {
    return this.errors.map(({ stepId, action, error }) => ({
      stepId,
      action,
      error,
    }))
  }

  snapshot(): RunRecord {
    return {
      ...this.run,
      status: this.status,
      flags: { ...this.flags },
      errors: this.storedErrors(),
      steps: this.steps.map((_, index) => this.stepRecord(index)),
    }
  }

  #exposesOutput(index: number, step: StepState): boolean {
    if (!step.hasOutput) {
      return false
    }
    if (step.status === "succeeded") {
      return true
    }
    // A step that finished after its timeout keeps its output.
    if (step.status === "timed_out") {
      return true
    }
    // A failed step that the run moves past still exposes its partial output.
    return (
      step.status === "failed" &&
      !!this.compiled.steps[index].options.continueOnPermanentFailure
    )
  }
}
