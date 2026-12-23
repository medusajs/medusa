export interface AdminCreateWorkflowsRun {
  transaction_id?: string | undefined
  input?: any
}

export interface AdminCancelWorkflowExecution {
  /**
   * The ID of the transaction to cancel.
   */
  transaction_id: string
}

export interface AdminRetryWorkflowCompensation {
  /**
   * The ID of the transaction to retry the failed compensations of.
   */
  transaction_id: string
}

export interface AdminCreateWorkflowsAsyncResponse {
  transaction_id: string
  step_id: string
  response?: any
  compensate_input?: any
  action?: "invoke" | "compensate" | undefined
}
