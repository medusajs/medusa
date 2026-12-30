import { NewTimer, TimerKind } from "../store/store"

type RunRef = { id: string; workflowId: string; definitionHash: string }

export const timerId = {
  resume: (runId: string) => `resume:${runId}`,
  retry: (runId: string, stepId: string) => `retry:${runId}:${stepId}`,
  stepTimeout: (runId: string, stepId: string, attempt: number) =>
    `step_timeout:${runId}:${stepId}:${attempt}`,
  runTimeout: (runId: string) => `run_timeout:${runId}`,
}

function timer(
  kind: TimerKind,
  id: string,
  run: RunRef,
  delayMs: number,
  step?: { stepId: string; attempt?: number }
): NewTimer {
  return {
    id,
    kind,
    runId: run.id,
    stepId: step?.stepId ?? null,
    attempt: step?.attempt ?? null,
    workflowId: run.workflowId,
    definitionHash: run.definitionHash,
    delayMs,
  }
}

export function resumeTimer(run: RunRef, delayMs: number): NewTimer {
  return timer("resume", timerId.resume(run.id), run, delayMs)
}

export function retryTimer(
  run: RunRef,
  stepId: string,
  delayMs: number
): NewTimer {
  return timer("retry", timerId.retry(run.id, stepId), run, delayMs, { stepId })
}

export function stepTimeoutTimer(
  run: RunRef,
  stepId: string,
  attempt: number,
  delayMs: number
): NewTimer {
  return timer(
    "step_timeout",
    timerId.stepTimeout(run.id, stepId, attempt),
    run,
    delayMs,
    { stepId, attempt }
  )
}

export function runTimeoutTimer(run: RunRef, delayMs: number): NewTimer {
  return timer("run_timeout", timerId.runTimeout(run.id), run, delayMs)
}
