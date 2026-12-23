/**
 * @oas [post] /admin/workflows-executions/{workflow_id}/cancel
 * operationId: PostWorkflowsExecutionsWorkflow_idCancel
 * summary: Cancel a Workflow Execution
 * description: Cancel a workflow execution by its transaction ID. The steps that already ran are compensated.
 * x-authenticated: true
 * parameters:
 *   - name: workflow_id
 *     in: path
 *     description: The workflow's ID.
 *     required: true
 *     schema:
 *       type: string
 * security:
 *   - api_token: []
 *   - cookie_auth: []
 *   - jwt_token: []
 * requestBody:
 *   content:
 *     application/json:
 *       schema:
 *         $ref: "#/components/schemas/AdminCancelWorkflowExecution"
 * x-codeSamples:
 *   - lang: JavaScript
 *     label: JS SDK
 *     source: |-
 *       import Medusa from "@medusajs/js-sdk"
 * 
 *       export const sdk = new Medusa({
 *         baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
 *         debug: import.meta.env.DEV,
 *         auth: {
 *           type: "session",
 *         },
 *       })
 * 
 *       sdk.admin.workflowExecution.cancel("create-order", { transaction_id: "123" })
 *       .then((data) => {
 *         console.log(data)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl -X POST '{backend_url}/admin/workflows-executions/{workflow_id}/cancel' \
 *       -H 'Authorization: Bearer {access_token}' \
 *       -H 'Content-Type: application/json' \
 *       --data-raw '{
 *         "transaction_id": "{value}"
 *       }'
 * tags:
 *   - Workflows Executions
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           type: object
 *           description: The cancelled workflow execution's details.
 *           required:
 *             - acknowledgement
 *           properties:
 *             acknowledgement:
 *               type: object
 *               description: The details of the workflow execution.
 *               required:
 *                 - workflowId
 *                 - transactionId
 *                 - hasFinished
 *                 - hasFailed
 *               properties:
 *                 workflowId:
 *                   type: string
 *                   title: workflowId
 *                   description: The ID of the workflow.
 *                 transactionId:
 *                   type: string
 *                   title: transactionId
 *                   description: The ID of the workflow execution's transaction.
 *                 parentStepIdempotencyKey:
 *                   type: string
 *                   title: parentStepIdempotencyKey
 *                   description: The idempotency key of the step that started the workflow execution, if it was started by another workflow.
 *                 hasFinished:
 *                   type: boolean
 *                   title: hasFinished
 *                   description: Whether the workflow execution has finished.
 *                 hasFailed:
 *                   type: boolean
 *                   title: hasFailed
 *                   description: Whether the workflow execution has failed.
 *   "400":
 *     $ref: "#/components/responses/400_error"
 *   "401":
 *     $ref: "#/components/responses/unauthorized"
 *   "404":
 *     $ref: "#/components/responses/not_found_error"
 *   "409":
 *     $ref: "#/components/responses/invalid_state_error"
 *   "422":
 *     $ref: "#/components/responses/invalid_request_error"
 *   "500":
 *     $ref: "#/components/responses/500_error"
 * 
*/

