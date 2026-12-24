/**
 * @oas [post] /admin/events/failed/retry/preview
 * operationId: PostEventsFailedRetryPreview
 * summary: Preview Failed Events Retry
 * description: Retrieve how many failed events would be delivered again if you retry them, either by filters or all of them. This doesn't retry the events. This API route only works with the Postgres Event Module.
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
 *             description: The filters of the failed events to preview retrying. At least one filter is required.
 *             required:
 *               - filters
 *             properties:
 *               filters:
 *                 $ref: "#/components/schemas/AdminFailedEventFilters"
 *           - type: object
 *             description: The option to preview retrying all failed events.
 *             required:
 *               - all
 *             properties:
 *               all:
 *                 type: boolean
 *                 title: all
 *                 description: Whether to preview retrying all failed events. Its value can only be `true`.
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
 *       sdk.admin.event.previewRetry({ all: true })
 *       .then(({ count, retryable_count, missing_subscriber_ids }) => {
 *         console.log(count, retryable_count, missing_subscriber_ids)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl -X POST '{backend_url}/admin/events/failed/retry/preview' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminRetryFailedEventsPreviewResponse"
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
 * x-since: 2.26.0
 * 
*/

