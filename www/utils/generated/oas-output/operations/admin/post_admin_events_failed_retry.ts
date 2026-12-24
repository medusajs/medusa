/**
 * @oas [post] /admin/events/failed/retry
 * operationId: PostEventsFailedRetry
 * summary: Retry Failed Events
 * description: Queue failed events for delivery again, either by filters or all of them. Subscribers that already succeeded don't run again, and events that have no subscriber left to run remain failed. This API route only works with the Postgres Event Module.
 * x-authenticated: true
 * parameters: []
 * security:
 *   - api_token: []
 *   - cookie_auth: []
 *   - jwt_token: []
 * requestBody:
 *   content:
 *     application/json:
 *       schema:
 *         oneOf:
 *           - type: object
 *             description: The filters of the failed events to retry. At least one filter is required.
 *             required:
 *               - filters
 *             properties:
 *               filters:
 *                 $ref: "#/components/schemas/AdminFailedEventFilters"
 *           - type: object
 *             description: The option to retry all failed events.
 *             required:
 *               - all
 *             properties:
 *               all:
 *                 type: boolean
 *                 title: all
 *                 description: Whether to retry all failed events. Its value can only be `true`.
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
 *       sdk.admin.event.retry({ filters: { id: ["evbus_123"] } })
 *       .then(({ retried_count, skipped_count }) => {
 *         console.log(retried_count, skipped_count)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl -X POST '{backend_url}/admin/events/failed/retry' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminRetryFailedEventsResponse"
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
 * x-workflow: retryFailedEventsWorkflow
 * x-events: []
 * x-since: 2.26.0
 * 
*/

