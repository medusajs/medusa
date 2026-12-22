import { HttpTypes } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class WorkflowExecution {
  /**
   * @ignore
   */
  private client: Client
  /**
   * @ignore
   */
  constructor(client: Client) {
    this.client = client
  }

  /**
   * This method retrieves a list of workflow executions. It sends a request to the
   * [List Workflow Executions](https://docs.medusajs.com/api/admin/workflows-executions/list-workflows-executions)
   * API route.
   *
   * @param queryParams - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The list of workflow executions.
   *
   * @example
   * To retrieve the list of workflow executions:
   *
   * ```ts
   * sdk.admin.workflowExecution.list()
   * .then(({ workflow_executions, count, limit, offset }) => {
   *   console.log(workflow_executions)
   * })
   * ```
   *
   * To configure the pagination, pass the `limit` and `offset` query parameters.
   *
   * For example, to retrieve only 10 items and skip 10 items:
   *
   * ```ts
   * sdk.admin.workflowExecution.list({
   *   limit: 10,
   *   offset: 10
   * })
   * .then(({ workflow_executions, count, limit, offset }) => {
   *   console.log(workflow_executions)
   * })
   * ```
   *
   * Using the `fields` query parameter, you can specify the fields and relations to retrieve
   * in each workflow execution:
   *
   * ```ts
   * sdk.admin.workflowExecution.list({
   *   fields: "id,name"
   * })
   * .then(({ workflow_executions, count, limit, offset }) => {
   *   console.log(workflow_executions)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/admin/select-fields-and-relations).
   */
  async list(
    queryParams?: HttpTypes.AdminGetWorkflowExecutionsParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminWorkflowExecutionListResponse>(
      `/admin/workflows-executions`,
      {
        query: queryParams,
        headers,
      }
    )
  }

  /**
   * This method retrieves a workflow execution by its ID. It sends a request to the
   * [Get Workflow Execution](https://docs.medusajs.com/api/admin/workflows-executions/get-exection)
   * API route.
   *
   * @param id - The ID of the workflow execution to retrieve.
   * @param headers - Headers to pass in the request.
   * @param query - Configure the fields to retrieve in the workflow execution.
   * @returns The workflow execution's details.
   *
   * @example
   * sdk.admin.workflowExecution.retrieve("wrk_123")
   * .then(({ workflow_execution }) => {
   *   console.log(workflow_execution)
   * })
   */
  async retrieve(
    id: string,
    headers?: ClientHeaders,
    query?: HttpTypes.AdminGetWorkflowExecutionDetailsParams
  ) {
    return await this.client.fetch<HttpTypes.AdminWorkflowExecutionResponse>(
      `/admin/workflows-executions/${encodeURIComponent(id)}`,
      {
        query,
        headers,
      }
    )
  }

  /**
   * This method runs a workflow. Only super admins can run workflows.
   *
   * @param workflowId - The ID of the workflow.
   * @param body - The details of the request.
   * @param headers - Headers to pass in the request.
   *
   * @example
   * sdk.admin.workflowExecution.run("create-order", { input: {} })
   * .then((data) => {
   *   console.log(data)
   * })
   */
  async run(
    workflowId: string,
    body: HttpTypes.AdminCreateWorkflowsRun,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminWorkflowRunResponse>(
      `/admin/workflows-executions/${encodeURIComponent(workflowId)}/run`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method cancels a workflow execution and reverts its completed steps.
   *
   * @param workflowId - The ID of the workflow.
   * @param body - The details of the request.
   * @param headers - Headers to pass in the request.
   *
   * @example
   * sdk.admin.workflowExecution.cancel("create-order", { transaction_id: "123" })
   * .then((data) => {
   *   console.log(data)
   * })
   */
  async cancel(
    workflowId: string,
    body: HttpTypes.AdminCancelWorkflowExecution,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminWorkflowRunResponse>(
      `/admin/workflows-executions/${encodeURIComponent(workflowId)}/cancel`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method reverts again the steps of a workflow execution that failed to
   * revert. It requires the `workflow_engine_v2` feature flag.
   *
   * @param workflowId - The ID of the workflow.
   * @param body - The details of the request.
   * @param headers - Headers to pass in the request.
   *
   * @example
   * sdk.admin.workflowExecution.retryCompensation("create-order", { transaction_id: "123" })
   * .then((data) => {
   *   console.log(data)
   * })
   */
  async retryCompensation(
    workflowId: string,
    body: HttpTypes.AdminRetryWorkflowCompensation,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminWorkflowRunResponse>(
      `/admin/workflows-executions/${encodeURIComponent(workflowId)}/compensation/retry`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method completes a step that waits for a response.
   *
   * @param workflowId - The ID of the workflow.
   * @param body - The details of the request.
   * @param headers - Headers to pass in the request.
   *
   * @example
   * sdk.admin.workflowExecution.setStepSuccess("create-order", { transaction_id: "123", step_id: "step-1" })
   * .then((data) => {
   *   console.log(data)
   * })
   */
  async setStepSuccess(
    workflowId: string,
    body: HttpTypes.AdminCreateWorkflowsAsyncResponse,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<{ success: boolean }>(
      `/admin/workflows-executions/${encodeURIComponent(workflowId)}/steps/success`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method fails a step that waits for a response.
   *
   * @param workflowId - The ID of the workflow.
   * @param body - The details of the request.
   * @param headers - Headers to pass in the request.
   *
   * @example
   * sdk.admin.workflowExecution.setStepFailure("create-order", { transaction_id: "123", step_id: "step-1" })
   * .then((data) => {
   *   console.log(data)
   * })
   */
  async setStepFailure(
    workflowId: string,
    body: HttpTypes.AdminCreateWorkflowsAsyncResponse,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<{ success: boolean }>(
      `/admin/workflows-executions/${encodeURIComponent(workflowId)}/steps/failure`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method lists the workflows that run on a schedule, such as scheduled jobs.
   * It requires the `workflow_engine_v2` feature flag.
   *
   * @param headers - Headers to pass in the request.
   * @returns The list of jobs.
   *
   * @example
   * sdk.admin.workflowExecution.listJobs()
   * .then(({ workflow_jobs }) => {
   *   console.log(workflow_jobs)
   * })
   */
  async listJobs(headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminWorkflowJobListResponse>(
      `/admin/workflow-jobs`,
      { headers }
    )
  }
}
