/**
 * @oas [get] /admin/events/delivered/{id}/payload
 * operationId: GetEventsDeliveredIdPayload
 * summary: Get a Delivered Event's Payload
 * description: Retrieve the full data and metadata of a delivered event, without hiding sensitive values. If Role-Based Access Control (RBAC) is enabled, the user must have the `event_payload:read`
 *   policy. This API route only works with the Postgres Event Module, which only keeps delivered events if its `deliveredRetentionMinutes` option is set.
 * x-authenticated: true
 * parameters:
 *   - name: id
 *     in: path
 *     description: The delivered event's ID.
 *     required: true
 *     schema:
 *       type: string
 * security:
 *   - api_token: []
 *   - cookie_auth: []
 *   - jwt_token: []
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
 *       sdk.admin.event.retrieveDeliveredPayload("evbus_123")
 *       .then(({ payload }) => {
 *         console.log(payload)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/admin/events/delivered/{id}/payload' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminDeliveredEventPayloadResponse"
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

