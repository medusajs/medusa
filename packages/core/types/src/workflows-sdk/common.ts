import { BaseFilterable, OperatorMap } from "../dal"
import {
  TransactionState,
  WorkflowExecutionStatus,
  WorkflowJobConcurrency,
} from "../http"

export interface WorkflowExecutionDTO {
  id: string
  workflow_id: string
  transaction_id: string
  /**
   * The id of the run, the same as `id`.
   */
  run_id?: string
  execution: Record<string, any> | null
  context: Record<string, any> | null
  state: TransactionState
  /**
   * How long, in seconds, the run is kept after it finishes.
   */
  retention_time?: number | null
  /**
   * The status of the run. Unlike `state`, it tells running from waiting and
   * reverted from cancelled. Only set by the Workflow Engine Module of the
   * `workflow_engine_v2` feature flag, like the fields below.
   */
  status?: WorkflowExecutionStatus
  /**
   * What the workflow returned.
   */
  result?: unknown
  finished_at?: Date | null
  /**
   * When the finished run is deleted.
   */
  retain_until?: Date | null
  /**
   * The run that started this one from one of its steps.
   */
  parent_run_id?: string | null
  parent_step_id?: string | null
  created_at: Date
  updated_at: Date
  deleted_at: Date | null
}

export interface FilterableWorkflowExecutionProps extends BaseFilterable<FilterableWorkflowExecutionProps> {
  q?: string
  id?: string | string[] | OperatorMap<string>
  run_id?: string | string[] | OperatorMap<string>
  workflow_id?: string | string[] | OperatorMap<string>
  transaction_id?: string | string[] | OperatorMap<string>
  state?: string | string[] | OperatorMap<string>
  status?: string | string[] | OperatorMap<string>
  parent_run_id?: string
  created_at?: string | OperatorMap<string>
  updated_at?: string | OperatorMap<string>
}

/**
 * A workflow that runs on a schedule.
 */
export interface WorkflowJobDTO {
  workflow_id: string
  cron: string | null
  /**
   * The time between runs, in milliseconds.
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
  remaining_executions: number | null
  next_run_at: Date | null
  last_run_at: Date | null
  /**
   * The last run, or null once it's no longer kept.
   */
  last_execution: Pick<WorkflowExecutionDTO, "id" | "status"> | null
}
