import { HttpTypes } from "@medusajs/types"

export type ExecutionStatus = HttpTypes.WorkflowExecutionStatus
export type StepStatus = HttpTypes.WorkflowExecutionStepStatus
export type StatusColor =
  "green" | "red" | "orange" | "blue" | "purple" | "grey"

export const EXECUTION_STATUS_COLOR: Record<ExecutionStatus, StatusColor> = {
  pending: "grey",
  running: "blue",
  waiting: "purple",
  compensating: "orange",
  succeeded: "green",
  compensated: "orange",
  cancelled: "grey",
  failed: "red",
}

export const STEP_STATUS_COLOR: Record<StepStatus, StatusColor> = {
  pending: "grey",
  running: "blue",
  waiting: "purple",
  retry_scheduled: "orange",
  succeeded: "green",
  skipped: "grey",
  failed: "red",
  timed_out: "red",
  compensating: "orange",
  compensated: "orange",
  compensation_failed: "red",
}

export const STATUS_BACKGROUND: Record<StatusColor, string> = {
  green: "bg-ui-tag-green-icon",
  red: "bg-ui-tag-red-icon",
  orange: "bg-ui-tag-orange-icon",
  blue: "bg-ui-tag-blue-icon",
  purple: "bg-ui-tag-purple-icon",
  grey: "bg-ui-tag-neutral-icon",
}

export const IN_PROGRESS_STATUSES: ExecutionStatus[] = [
  "pending",
  "running",
  "waiting",
  "compensating",
]

export const FINISHED_STATUSES: ExecutionStatus[] = [
  "succeeded",
  "compensated",
  "cancelled",
  "failed",
]

/**
 * The engine cancels a run by reverting it, so one that is already reverting
 * can't be cancelled.
 */
export const CANCELLABLE_STATUSES: ExecutionStatus[] = [
  "pending",
  "running",
  "waiting",
]

export const isInProgress = (status?: ExecutionStatus) =>
  !!status && IN_PROGRESS_STATUSES.includes(status)
