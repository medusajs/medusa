/**
 * @oas [get] /admin/events/delivered/{id}
 * operationId: GetEventsDeliveredId
 * summary: Get a Delivered Event
 * description: Retrieve a delivered event by its ID, including the status of each of its subscribers. Values in the event's data that may be sensitive are replaced with `[hidden]`. This API route only
 *   works with the Postgres Event Module, which only keeps delivered events if its `deliveredRetentionMinutes` option is set.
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
 *       sdk.admin.event.retrieveDelivered("evbus_123")
 *       .then(({ event }) => {
 *         console.log(event)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/admin/events/delivered/{id}' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminDeliveredEventResponse"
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

