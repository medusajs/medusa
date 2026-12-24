/**
 * @oas [post] /admin/events/failed/retry/preview
 * operationId: PostEventsFailedRetryPreview
 * summary: Create Event
 * description: Create a event.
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
 *             description: SUMMARY
 *             required:
 *               - filters
 *             properties:
 *               filters:
 *                 $ref: "#/components/schemas/AdminFailedEventFilters"
 *           - type: object
 *             description: SUMMARY
 *             required:
 *               - all
 *             properties:
 *               all:
 *                 type: boolean
 *                 title: all
 *                 description: The event's all.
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

