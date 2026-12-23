/**
 * @oas [post] /admin/workflows-executions/{workflow_id}/compensation/retry
 * operationId: PostWorkflowsExecutionsWorkflow_idCompensationRetry
 * summary: Add Retry to Workflows Execution
 * description: Add a Retry to a workflows execution
 * x-authenticated: true
 * parameters:
 *   - name: workflow_id
 *     in: path
 *     description: The workflows execution's workflow id.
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
 *         $ref: "#/components/schemas/AdminRetryWorkflowCompensation"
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
 *       sdk.admin.workflowExecution.retryCompensation("create-order", { transaction_id: "123" })
 *       .then((data) => {
 *         console.log(data)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl -X POST '{backend_url}/admin/workflows-executions/{workflow_id}/compensation/retry' \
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
 *           description: SUMMARY
 *           required:
 *             - acknowledgement
 *           properties:
 *             acknowledgement:
 *               type: object
 *               description: The workflows execution's acknowledgement.
 *               required:
 *                 - workflowId
 *                 - transactionId
 *                 - hasFinished
 *                 - hasFailed
 *               properties:
 *                 workflowId:
 *                   type: string
 *                   title: workflowId
 *                   description: The acknowledgement's workflowid.
 *                 transactionId:
 *                   type: string
 *                   title: transactionId
 *                   description: The acknowledgement's transactionid.
 *                 parentStepIdempotencyKey:
 *                   type: string
 *                   title: parentStepIdempotencyKey
 *                   description: The acknowledgement's parentstepidempotencykey.
 *                 hasFinished:
 *                   type: boolean
 *                   title: hasFinished
 *                   description: The acknowledgement's hasfinished.
 *                 hasFailed:
 *                   type: boolean
 *                   title: hasFailed
 *                   description: The acknowledgement's hasfailed.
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

