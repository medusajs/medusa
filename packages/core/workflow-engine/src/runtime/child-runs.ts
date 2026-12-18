import { serialize, serializeError } from "../serialization/serializer"
import { RunChanges, RunRecord, StepOutcome, Store } from "../store/store"
import { RunState } from "./run-state"
import { RunScope } from "./scope"
import { FINAL_RUN_STATUSES, isFinalRunStatus } from "./transitions"

export interface ParentStep {
  runId: string
  stepId: string
}

/**
 * What a step asks for when it starts a child: a step run again starts the
 * same calls, so an earlier attempt's child stands for the call with its
 * transaction id or its input.
 */
export interface ChildCall {
  transactionId: string
  input: unknown
}

export interface ChildRunsDeps {
  store: Store
  logger: { error(message: string, error?: unknown): void }
  cancel(runId: string): Promise<unknown>
}

/**
 * How a step of a parent run and the child runs it starts find each other.
 * A child records the attempt of the step that started it, so a step run
 * again after an interruption takes over that attempt's child.
 */
export class ChildRuns {
  // The earlier children each step attempt running here has taken over.
  readonly #taken = new WeakMap<RunScope, Set<string>>()

  constructor(private readonly deps: ChildRunsDeps) {}

  /**
   * The attempt of the parent's step that is starting a child.
   */
  async parentStepAttempt(
    parent: ParentStep,
    scope: RunScope | undefined
  ): Promise<number | undefined> {
    if (scope?.runId === parent.runId && scope.stepId === parent.stepId) {
      return scope.attempt
    }
    const run = await this.deps.store.loadRun(parent.runId, { steps: true })
    return run?.steps?.find((step) => step.stepId === parent.stepId)?.attempt
  }

  /**
   * The child an interrupted earlier attempt of the step started for this
   * call: the step run again waits on it, or takes its result, rather than
   * starting another. Recovery continues that child on its own. One that
   * still runs is always the interrupted attempt's, since a step that starts
   * a child waits for it; a succeeded one only counts if the step was
   * interrupted, as a step that failed after its child succeeded is retried
   * with a new child.
   *
   * A step can start several children of one workflow, so a child only
   * stands for the call with its transaction id or its input, and each is
   * taken by one call of the attempt (`scope`, when the step runs here).
   */
  async interruptedAttemptChild(
    workflowId: string,
    parent: ParentStep,
    attempt: number,
    call: ChildCall,
    scope?: RunScope
  ): Promise<RunRecord | undefined> {
    const { store } = this.deps
    const [children] = await store.queryRuns({
      parentRunId: parent.runId,
      workflowId,
      statusNot: [...FINAL_RUN_STATUSES].filter(
        (status) => status !== "succeeded"
      ),
    })
    const taken = scope ? this.#taken.get(scope) : undefined
    const input = serialize(call.input)
    const earlier = children
      .filter(
        (child) =>
          child.parentStepId === parent.stepId &&
          (typeof child.parentStepAttempt !== "number" ||
            child.parentStepAttempt < attempt) &&
          !taken?.has(child.id) &&
          (child.transactionId === call.transactionId ||
            serialize(child.input) === input)
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    let found = earlier.find((child) => !isFinalRunStatus(child.status))
    if (!found) {
      const succeeded = earlier.find((child) => child.status === "succeeded")
      if (!succeeded) {
        return undefined
      }
      const parentRun = await store.loadRun(parent.runId)
      if (!parentRun?.flags.interruptions?.[parent.stepId]) {
        return undefined
      }
      // Another call may have taken it while the parent was loading.
      if (scope && this.#taken.get(scope)?.has(succeeded.id)) {
        return undefined
      }
      found = succeeded
    }
    if (scope) {
      const set = this.#taken.get(scope) ?? new Set<string>()
      set.add(found.id)
      this.#taken.set(scope, set)
    }
    return found
  }

  /**
   * A child that finished before its parent's nested step was waiting could
   * not complete it. Before the parent parks, such children complete their
   * step from what they stored.
   */
  async settleFinished(state: RunState) {
    const runId = state.run.id
    const waiting = new Map<string, number>()
    state.steps.forEach((step, index) => {
      if (
        step.status === "waiting" &&
        state.compiled.steps[index].options.nested
      ) {
        waiting.set(state.stepId(index), step.attempt)
      }
    })
    if (!waiting.size) {
      return
    }
    const [children] = await this.deps.store.queryRuns({
      parentRunId: runId,
      status: [...FINAL_RUN_STATUSES],
    })
    // Only the waiting attempt's child: a finished child of an earlier
    // attempt may be the one that decided that attempt.
    for (const child of children) {
      const stepId = child.parentStepId
      const attempt = stepId ? waiting.get(stepId) : undefined
      const childAttempt = child.parentStepAttempt
      if (
        !stepId ||
        attempt === undefined ||
        !child.completesParentStep ||
        (typeof childAttempt === "number" && childAttempt !== attempt)
      ) {
        continue
      }
      waiting.delete(stepId)
      await this.deps.store.completeWaitingStep(
        runId,
        stepId,
        childOutcome(
          child,
          child.result,
          child.errors?.find((e) => e.action === "invoke")?.error
        ),
        undefined,
        { attempt }
      )
    }
  }

  /**
   * Cancels the unfinished child runs a step started.
   */
  async cancel(parentRunId: string, stepId: string) {
    const { store, logger } = this.deps
    const [children] = await store.queryRuns({
      parentRunId,
      status: ["pending", "running", "waiting"],
    })
    await Promise.all(
      children
        .filter((child) => child.parentStepId === stepId)
        .map((child) =>
          this.deps
            .cancel(child.id)
            .catch((error) =>
              logger.error(
                `Failed to cancel run ${child.id}, a child of step "${stepId}" of run ${parentRunId}`,
                error
              )
            )
        )
    )
  }
}

/**
 * The outcome a finished child reports to the step of its parent.
 */
export function childOutcome(
  run: RunRecord,
  result: unknown,
  error: unknown
): StepOutcome {
  if (run.status === "succeeded") {
    return { kind: "output", output: result, compensateInput: result }
  }
  return {
    kind: "failure",
    error: serializeError(
      error ?? new Error(`Child workflow "${run.workflowId}" ${run.status}`)
    ),
    permanent: false,
  }
}

/**
 * The completion of the parent's step that a finished child writes with its
 * final commit, if it completes one.
 */
export function parentCompletion(
  run: RunRecord,
  result: unknown,
  error: unknown
): RunChanges["completeParent"] {
  if (!run.parentRunId || !run.parentStepId || !run.completesParentStep) {
    return undefined
  }
  const attempt = run.parentStepAttempt
  return {
    runId: run.parentRunId,
    stepId: run.parentStepId,
    outcome: childOutcome(run, result, error),
    ...(typeof attempt === "number" ? { attempt } : {}),
  }
}
