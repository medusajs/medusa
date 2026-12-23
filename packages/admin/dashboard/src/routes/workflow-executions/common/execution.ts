import { HttpTypes } from "@medusajs/types"
import { getExecutionSteps, getStepName } from "../utils"
import { StepStatus } from "./status"

type Execution = HttpTypes.AdminWorkflowExecution
type Step = HttpTypes.AdminWorkflowExecutionStep

export const EXECUTIONS_PATH = "/settings/workflows"
export const JOBS_PATH = "/settings/workflows/jobs"

/**
 * Fields that only the engine behind the `workflow_engine_v2` flag has.
 */
export const EXECUTION_LIST_FIELDS = "+status,+finished_at"
export const EXECUTION_DETAIL_FIELDS =
  "+status,+result,+finished_at,+retain_until,+parent_run_id,+parent_step_id"

export const toTime = (date?: Date | string | number | null) => {
  return date ? new Date(date).getTime() : null
}

/**
 * Jobs defined in `src/jobs` run as workflows named `job-<name>`.
 */
export const getJobName = (workflowId: string) =>
  workflowId.replace(/^job-/, "")

/**
 * When a job's run was due, from the transaction ID the engine gives it.
 */
export const getScheduledFor = (
  execution: Pick<Execution, "workflow_id" | "transaction_id">
): Date | null => {
  const prefix = `schedule:${execution.workflow_id}:`
  if (!execution.transaction_id.startsWith(prefix)) {
    return null
  }
  const date = new Date(execution.transaction_id.slice(prefix.length))
  return isNaN(date.getTime()) ? null : date
}

export const getExecutionName = (execution: Execution) => {
  return getScheduledFor(execution)
    ? getJobName(execution.workflow_id)
    : execution.workflow_id
}

/**
 * The engine marks every step it goes back over as reverted. A step that
 * failed is still shown as failed, and one with nothing to revert keeps its
 * success.
 */
export const getDisplayStatus = (step: Step): StepStatus => {
  if (step.status !== "compensated") {
    return step.status ?? "pending"
  }
  if (step.error_message) {
    return "failed"
  }
  return step.definition?.noCompensation ? "succeeded" : "compensated"
}

/**
 * Whether the step did its work, including when it was reverted later.
 */
export const isCompleted = (step: Step) =>
  !step.error_message &&
  [
    "succeeded",
    "skipped",
    "compensating",
    "compensated",
    "compensation_failed",
  ].includes(step.status!)

// Most telling first: what broke, then what the execution is held up by.
const NOTABLE: StepStatus[] = [
  "compensation_failed",
  "failed",
  "timed_out",
  "retry_scheduled",
  "waiting",
  "running",
  "compensating",
]

/**
 * The step that explains where the execution is or why it stopped. A failed
 * step the workflow moved past doesn't explain a run that succeeded.
 */
export const getNotableStep = (execution: Execution): Step | undefined => {
  if (execution.status === "succeeded") {
    return undefined
  }
  const steps = getExecutionSteps(execution.execution?.steps)
  for (const status of NOTABLE) {
    const step = steps.find((candidate) => candidate.status === status)
    if (step) {
      return step
    }
  }
  // A step that failed after having an effect is itself reverted.
  return steps.find((step) => step.error_message)
}

export const getStepError = (
  execution: Execution,
  step: Step,
  handlerType: "invoke" | "compensate" = "invoke"
) =>
  [...(execution.context?.errors ?? [])]
    .reverse()
    .find(
      (error) =>
        error.action === getStepName(step) && error.handlerType === handlerType
    )?.error as { message?: string; stack?: string } | undefined

export const getDuration = (
  start: number | null,
  end: number | null,
  now: number
): number | null => {
  return start === null ? null : Math.max(0, (end ?? now) - start)
}

export const formatDuration = (ms: number | null): string => {
  if (ms === null) {
    return "-"
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`
  }
  // Rounded first, so 59.96 s shows as 1 min and not as 60 s.
  const tenths = Math.round(ms / 100) / 10
  if (tenths < 60) {
    return `${tenths} s`
  }
  const units: [string, number][] = [
    ["d", 86_400],
    ["h", 3600],
    ["min", 60],
    ["s", 1],
  ]
  let rest = Math.round(ms / 1000)
  const parts: string[] = []
  for (const [unit, size] of units) {
    const value = Math.floor(rest / size)
    rest -= value * size
    if (value || parts.length) {
      parts.push(`${value} ${unit}`)
    }
  }
  return parts
    .slice(0, 2)
    .filter((part) => !part.startsWith("0 "))
    .join(" ")
}

export type StepTiming = {
  start: number
  end: number
  /**
   * Percentages of the execution's duration.
   */
  left: number
  width: number
}

/**
 * Where each step that started falls in the execution. Instances' clocks may
 * differ slightly, so bars are kept within the execution.
 */
export const getStepTimings = (
  execution: Execution,
  now: number
): { start: number; end: number; steps: Map<string, StepTiming> } => {
  const steps = getExecutionSteps(execution.execution?.steps)
  const started = steps.flatMap((step) => step.startedAt || [])
  const finished = steps.flatMap((step) => step.finishedAt || [])
  const start = Math.min(toTime(execution.created_at) ?? now, ...started)
  const end = Math.max(
    toTime(execution.finished_at) ?? now,
    ...finished,
    start + 1
  )
  const total = end - start

  const timings = new Map<string, StepTiming>()
  for (const step of steps) {
    if (!step.startedAt) {
      continue
    }
    const stepEnd = Math.max(step.finishedAt ?? end, step.startedAt)
    timings.set(step.id, {
      start: step.startedAt,
      end: stepEnd,
      left: ((step.startedAt - start) / total) * 100,
      width: ((stepEnd - step.startedAt) / total) * 100,
    })
  }
  return { start, end, steps: timings }
}

/**
 * When a waiting step times out, if it does.
 */
export const getStepDeadline = (step: Step): number | null => {
  const timeout = (step.definition as { timeout?: number } | undefined)?.timeout
  return timeout && step.startedAt ? step.startedAt + timeout * 1000 : null
}
