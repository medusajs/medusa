import { Acknowledgement } from "../../../workflows-sdk"
import { PaginatedResponse } from "../../common/response"
import { AdminWorkflowExecution, AdminWorkflowJob } from "./entities"

export interface AdminWorkflowExecutionResponse {
  /**
   * The workflow execution's details.
   */
  workflow_execution: AdminWorkflowExecution
}

export type AdminWorkflowExecutionListResponse = PaginatedResponse<{
  /**
   * The list of workflow executions.
   */
  workflow_executions: AdminWorkflowExecution[]
}>

export type AdminWorkflowRunResponse = {
  acknowledgement: Acknowledgement
}

export interface AdminWorkflowJobListResponse {
  /**
   * The list of jobs.
   */
  workflow_jobs: AdminWorkflowJob[]
  /**
   * The total number of jobs.
   */
  count: number
}
