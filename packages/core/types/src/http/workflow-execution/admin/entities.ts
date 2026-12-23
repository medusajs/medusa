export type TransactionStepStatus =
  "idle" | "ok" | "waiting_response" | "temp_failure" | "permanent_failure"

export type TransactionState =
  | "not_started"
  | "invoking"
  | "waiting_to_compensate"
  | "compensating"
  | "done"
  | "reverted"
  | "failed"

export type TransactionStepState =
  | "not_started"
  | "invoking"
  | "compensating"
  | "done"
  | "reverted"
  | "failed"
  | "dormant"
  | "skipped"
  | "skipped_failure"
  | "timeout"

/**
 * The status of a workflow execution. `compensated` executions failed and were
 * reverted, and a `failed` one couldn't be reverted completely.
 */
export type WorkflowExecutionStatus =
  | "pending"
  | "running"
  | "waiting"
  | "compensating"
  | "succeeded"
  | "compensated"
  | "cancelled"
  | "failed"

export type WorkflowExecutionStepStatus =
  | "pending"
  | "running"
  | "waiting"
  | "retry_scheduled"
  | "succeeded"
  | "skipped"
  | "failed"
  | "timed_out"
  | "compensating"
  | "compensated"
  | "compensation_failed"

export type WorkflowJobConcurrency = "allow" | "forbid"

export interface AdminWorkflowExecutionExecution {
  /**
   * The details of the workflow execution's steps.
   * The key is the step's ID, and the value is the step's details.
   */
  steps: Record<string, AdminWorkflowExecutionStep>
  /**
   * The ID of the run.
   */
  runId?: string
  /**
   * The date the workflow execution started, in milliseconds.
   */
  startedAt?: number
  /**
   * The date the workflow execution timed out, in milliseconds. Only set
   * when the workflow execution timed out.
   */
  timedOutAt?: number | null
  /**
   * The date cancelling the workflow execution was requested, in milliseconds.
   */
  cancelledAt?: number | null
}

export type StepInvokeResult = {
  /**
   * The output details of the step.
   */
  output: {
    /**
     * The output of the step. This is the first parameter
     * passed to the returned `StepResponse` function.
     */
    output: unknown
    /**
     * The input of the step's compensation function.
     * This is the second parameter passed to the returned `StepResponse` function.
     */
    compensateInput: unknown
  }
}

export type StepError = {
  /**
   * The error details.
   */
  error: Record<string, unknown>
  /**
   * The ID of the action that failed.
   */
  action: string
  /**
   * The type of the handler that failed. It can be `invoke` or `compensate`.
   */
  handlerType: string
}

export interface WorkflowExecutionContext {
  /**
   * The data of the workflow execution.
   */
  data: {
    /**
     * The details of the invocation of the workflow execution's steps.
     * The key is the step's ID, and the value is the step's details.
     *
     * These details are only included for steps that have their `saveResponse` property set to `true`.
     */
    invoke: Record<string, StepInvokeResult>
    /**
     * The payload or input of the workflow execution.
     */
    payload?: unknown
  }
  /**
   * The output of the compensation function of the workflow execution.
   * The key is the step's ID, and the value is the compensation function's output.
   *
   * These details are only included for steps that have their `saveResponse` property set to `true`.
   */
  compensate: Record<string, unknown>
  /**
   * The errors of the workflow execution.
   */
  errors: StepError[]
}

export interface WorkflowExecutionDefinition {
  /**
   * The ID of the step.
   */
  action?: string
  /**
   * If true, the step is executed asynchronously. This means that the workflow will not wait for the response of this step.
   * Async steps require to have their responses set using `setStepSuccess` or `setStepFailure`, unless it is combined with `backgroundExecution: true`.
   * If combined with a timeout, and any response is not set within that interval, the step will be marked as `TransactionStepStatus.TIMEOUT` and the workflow will be reverted immediately.
   */
  async?: boolean
  /**
   * If true, the compensation function for this step is executed asynchronously. Which means, the response has to be set using `setStepSuccess` or `setStepFailure`.
   */
  compensateAsync?: boolean
  /**
   * If true, no compensation action will be triggered for this step in case of a failure.
   */
  noCompensation?: boolean
  /**
   * Indicates whether the workflow should continue even if there is a permanent failure in this step.
   * In case it is set to true, the current step will be marked as TransactionStepState.PERMANENT_FAILURE and the next steps will be executed.
   */
  continueOnPermanentFailure?: boolean
  /**
   * Indicates whether the workflow should skip all subsequent steps in case of a permanent failure in this step.
   * In case it is set to true, the next steps of the workflow will not be executed and their status will be marked as TransactionStepState.SKIPPED_FAILURE.
   * In case it is a string, the next steps until the step name provided will be skipped and the workflow will be resumed from the step provided.
   */
  skipOnPermanentFailure?: boolean | string

  /**
   * The maximum number of times this step should be retried in case of temporary failures.
   * The default is 0 (no retries).
   */
  maxRetries?: number
  /**
   * If true, the step will be retried automatically in case of a temporary failure.
   * The default is true.
   */
  autoRetry?: boolean
  /**
   * If true, the workflow will not wait for their sibling steps to complete before moving to the next step.
   */
  noWait?: boolean
  /**
   * The interval (in seconds) between retry attempts after a temporary failure.
   * The default is to retry immediately.
   */
  retryInterval?: number
  /**
   * The interval (in seconds) to retry a step even if its status is `TransactionStepStatus.WAITING`.
   */
  retryIntervalAwaiting?: number
  /**
   * The maximum number of times to retry a step even if its status is `TransactionStepStatus.WAITING`.
   */
  maxAwaitingRetries?: number
  /**
   * If true, the response of this step will be stored.
   * Default is true.
   */
  saveResponse?: boolean
  /**
   * The maximum amount of time (in seconds) to wait for this step to complete.
   * This is NOT an execution timeout, the step will always be executed and wait for its response.
   * If the response is not received within the timeout set, it will be marked as `TransactionStepStatus.TIMEOUT` and the workflow will be reverted as soon as it receives the response.
   */
  timeout?: number
}

export interface WorkflowExecutionFn {
  /**
   * The state of the step.
   */
  state: TransactionStepState
  /**
   * The status of the step.
   */
  status: TransactionStepStatus
}

export interface AdminWorkflowExecutionStep {
  /**
   * The ID of the step.
   */
  id: string
  /**
   * The invoke function of the step.
   */
  invoke: WorkflowExecutionFn
  /**
   * The definition of the step.
   */
  definition: WorkflowExecutionDefinition
  /**
   * The compensate function of the step.
   */
  compensate: WorkflowExecutionFn
  /**
   * The depth of the step.
   */
  depth: number
  /**
   * The date the step's latest attempt was started, in milliseconds.
   */
  startedAt: number
  /**
   * The ID of the step, as defined in the workflow.
   */
  step_id?: string
  /**
   * The IDs of the steps this step runs after. Empty for the first steps.
   */
  depends_on?: string[]
  /**
   * The number of times the step was attempted.
   */
  attempts?: number
  /**
   * The number of failed attempts of the step.
   */
  failures?: number
  /**
   * The date the step's latest attempt was started, in milliseconds.
   */
  lastAttempt?: number | null
  /**
   * The date the step timed out, in milliseconds. Only set when the step
   * timed out.
   */
  timedOutAt?: number | null
  /**
   * The status of the step. Only set when the `workflow_engine_v2` feature
   * flag is enabled.
   */
  status?: WorkflowExecutionStepStatus
  /**
   * The date the step's latest attempt finished, in milliseconds. Only set
   * when the `workflow_engine_v2` feature flag is enabled.
   */
  finishedAt?: number | null
  /**
   * The message of the error the step's latest attempt failed with. Only set
   * when the `workflow_engine_v2` feature flag is enabled.
   */
  error_message?: string | null
}

export interface AdminWorkflowExecution {
  /**
   * The ID of the workflow execution.
   */
  id: string
  /**
   * The ID of the workflow.
   */
  workflow_id: string
  /**
   * The ID of the transaction.
   */
  transaction_id: string
  /**
   * The ID of the run.
   */
  run_id?: string
  /**
   * The execution details of the workflow.
   */
  execution: AdminWorkflowExecutionExecution
  /**
   * The context of the workflow execution.
   * This includes the data, errors and the output of the step and compensation functions of the workflow execution.
   */
  context: WorkflowExecutionContext
  /**
   * The state of the workflow execution.
   */
  state: TransactionState
  /**
   * The status of the workflow execution. Unlike `state`, it tells running from
   * waiting and reverted from cancelled. Only available when the
   * `workflow_engine_v2` feature flag is enabled, like the fields below.
   */
  status?: WorkflowExecutionStatus
  /**
   * What the workflow returned.
   */
  result?: unknown
  /**
   * The date the workflow execution finished.
   */
  finished_at?: Date | string | null
  /**
   * The date the finished workflow execution is deleted.
   */
  retain_until?: Date | string | null
  /**
   * The ID of the workflow execution that started this one.
   */
  parent_run_id?: string | null
  /**
   * The ID of the step that started this workflow execution.
   */
  parent_step_id?: string | null
  /**
   * The date the workflow execution was created.
   */
  created_at: Date
  /**
   * The date the workflow execution was updated.
   */
  updated_at: Date
  /**
   * The date the workflow execution was deleted.
   */
  deleted_at?: Date | null
}

/**
 * A workflow that runs on a schedule.
 */
export interface AdminWorkflowJob {
  /**
   * The ID of the workflow the job runs.
   */
  workflow_id: string
  /**
   * The job's cron expression, if it doesn't run on an interval.
   */
  cron: string | null
  /**
   * The time between runs in milliseconds, if the job doesn't run on a cron
   * expression.
   */
  interval: number | null
  /**
   * Whether a run may start while the previous one is still running.
   */
  concurrency: WorkflowJobConcurrency
  /**
   * How many times the job runs in total. Null when it's not limited.
   */
  number_of_executions: number | null
  /**
   * How many runs are left. Null when they're not limited.
   */
  remaining_executions: number | null
  /**
   * The date the job runs next.
   */
  next_run_at: Date | string | null
  /**
   * The date the job last ran on schedule.
   */
  last_run_at: Date | string | null
  /**
   * The job's last scheduled execution, or null once it's no longer kept.
   */
  last_execution: Pick<AdminWorkflowExecution, "id" | "status"> | null
}
