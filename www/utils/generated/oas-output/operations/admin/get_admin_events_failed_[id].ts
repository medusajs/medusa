/**
 * @oas [get] /admin/events/failed/{id}
 * operationId: GetEventsFailedId
 * summary: Get a Failed Event
 * description: Retrieve a failed event by its ID, including the status of each of its subscribers. Values in the event's data that may be sensitive are replaced with `[hidden]`. This API route only
 *   works with the Postgres Event Module.
 * x-authenticated: true
 * parameters:
 *   - name: id
 *     in: path
 *     description: The failed event's ID.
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
 *       sdk.admin.event.retrieveFailed("evbus_123")
 *       .then(({ event }) => {
 *         console.log(event)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/admin/events/failed/{id}' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminFailedEventResponse"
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

