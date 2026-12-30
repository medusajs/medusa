import { WorkflowRegistry } from "../definition/registry"
import { StepTimeoutError } from "../errors"
import { Clock } from "../runtime/clock"
import { isFinalRunStatus } from "../runtime/transitions"
import type { Executor } from "../runtime/executor"
import { serializeError } from "../serialization/serializer"
import { Store, TimerRecord } from "../store/store"
import { ContinueOptions, ContinueResult } from "./types"

const BUSY_RETRY_MS = 1000
// A run busy on this instance is released soon, usually when its executor
// parks, so its timers are tried again sooner than one held elsewhere.
const LOCAL_BUSY_RETRY_MS = 50

export interface TimerHandlerDeps {
  store: Store
  clock: Clock
  owner: string
  leaseTtlMs: number
  runTimeoutTakeoverMs: number
  registry: WorkflowRegistry
  loadWorkflow(workflowId: string): Promise<void> | undefined
  activeExecutor(runId: string): Executor | undefined
  /**
   * Asks the dispatcher to look for due work at the given time.
   */
  wakeAt?(at: Date): void
  continueRun(runId: string, options?: ContinueOptions): Promise<ContinueResult>
}

/**
 * Acts on a claimed timer, then completes it, or defers it when another
 * holder of the run must act first.
 */
export async function handleTimer(deps: TimerHandlerDeps, timer: TimerRecord) {
  const generation = timer.generation ?? 0
  const loading = deps.loadWorkflow(timer.workflowId)
  if (loading) {
    await loading
  }
  const result = await runTimer(deps, timer)

  if (result.outcome === "busy") {
    const delay = deps.activeExecutor(timer.runId)
      ? LOCAL_BUSY_RETRY_MS
      : BUSY_RETRY_MS
    await deps.store.deferTimer(timer.id, generation, delay)
    deps.wakeAt?.(new Date(deps.clock.now() + delay))
    return
  }
  await deps.store.completeTimer(timer.id, generation)
}

async function runTimer(
  deps: TimerHandlerDeps,
  timer: TimerRecord
): Promise<ContinueResult> {
  switch (timer.kind) {
    case "retry":
      return retry(deps, timer)
    case "step_timeout":
      return stepTimeout(deps, timer)
    case "run_timeout":
      return runTimeout(deps, timer)
    case "resume":
      return deps.continueRun(timer.runId)
    default: {
      const unknown: never = timer.kind
      throw new Error(`Unknown timer kind "${unknown}" of timer ${timer.id}`)
    }
  }
}

/**
 * The executor that takes the run moves the step from `retry_scheduled` to
 * its next attempt in its own commit, so the timer is kept until that commit
 * is stored. A step that already moved on is left alone: a stale timer must
 * not relaunch an attempt that already started.
 */
async function retry(
  deps: TimerHandlerDeps,
  timer: TimerRecord
): Promise<ContinueResult> {
  const step = await scheduledStep(deps, timer)
  if (step?.status !== "retry_scheduled") {
    return { outcome: "done" }
  }
  const result = await deps.continueRun(timer.runId, {
    retryStepId: timer.stepId!,
  })
  const after = await scheduledStep(deps, timer)
  if (after?.status === "retry_scheduled" && after.attempt === step.attempt) {
    return { outcome: "busy" }
  }
  return result
}

async function scheduledStep(deps: TimerHandlerDeps, timer: TimerRecord) {
  const run = await deps.store.loadRun(timer.runId, { steps: true })
  return run?.steps?.find((s) => s.stepId === timer.stepId)
}

async function stepTimeout(
  deps: TimerHandlerDeps,
  timer: TimerRecord
): Promise<ContinueResult> {
  const stepId = timer.stepId!
  const compiled = deps.registry.find(timer.workflowId)
  const index = compiled?.indexById.get(stepId)
  const node = index === undefined ? undefined : compiled!.steps[index]
  // Only the attempt the timer was set for times out.
  await deps.store.completeWaitingStep(
    timer.runId,
    stepId,
    {
      kind: "failure",
      error: serializeError(
        new StepTimeoutError(stepId, node?.options.timeoutMs ?? 0)
      ),
      permanent: true,
      timedOut: true,
    },
    undefined,
    { attempt: timer.attempt ?? undefined }
  )
  return deps.continueRun(timer.runId)
}

async function runTimeout(
  deps: TimerHandlerDeps,
  timer: TimerRecord
): Promise<ContinueResult> {
  const active = deps.activeExecutor(timer.runId)
  // A parking executor no longer reacts to its deadline. Once it detached,
  // the deferred timer continues the run, which then times out.
  if (active?.parking) {
    return { outcome: "busy" }
  }
  if (active) {
    active.requestTimeout()
    return { outcome: "notified" }
  }
  const result = await deps.continueRun(timer.runId)
  if (result.outcome !== "busy") {
    return result
  }
  // A holder that reacted to the deadline is compensating, or done; one that
  // does not react is taken over.
  const run = await deps.store.loadRun(timer.runId)
  if (!run || run.status === "compensating" || isFinalRunStatus(run.status)) {
    return { outcome: "done" }
  }
  // Both times are on the store's clock: the timer was deferred until then.
  const takeoverAt =
    new Date(run.deadlineAt ?? 0).getTime() + deps.runTimeoutTakeoverMs
  if (new Date(timer.dueAt).getTime() >= takeoverAt) {
    return deps.continueRun(timer.runId, { force: true })
  }
  return result
}
