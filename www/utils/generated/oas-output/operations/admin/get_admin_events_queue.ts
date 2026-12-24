/**
 * @oas [get] /admin/events/queue
 * operationId: GetEventsQueue
 * summary: List Events
 * description: Retrieve a list of events. The events can be filtered by fields such as `id`. The events can also be sorted or paginated.
 * x-authenticated: true
 * parameters:
 *   - name: limit
 *     in: query
 *     description: Limit the number of items returned in the list.
 *     required: false
 *     schema:
 *       type: number
 *       title: limit
 *       description: Limit the number of items returned in the list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: offset
 *     in: query
 *     description: The number of items to skip when retrieving a list.
 *     required: false
 *     schema:
 *       type: number
 *       title: offset
 *       description: The number of items to skip when retrieving a list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: name
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: name
 *           description: The event's name.
 *         - type: array
 *           description: The event's name.
 *           items:
 *             type: string
 *             title: name
 *             description: The name's details.
 *   - name: state
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           description: Filter by what the events wait for.
 *           enum:
 *             - ready
 *             - delivering
 *             - retrying
 *             - scheduled
 *             - blocked
 *             - held
 *         - type: array
 *           description: The event's state.
 *           items:
 *             type: string
 *             description: The state's details.
 *             enum:
 *               - ready
 *               - delivering
 *               - retrying
 *               - scheduled
 *               - blocked
 *               - held
 *   - name: ordering_key
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: ordering_key
 *           description: The event's ordering key.
 *         - type: array
 *           description: The event's ordering key.
 *           items:
 *             type: string
 *             title: ordering_key
 *             description: The ordering key's details.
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
 *       sdk.admin.event.listQueued({ state: ["retrying", "scheduled"] })
 *       .then(({ events, count, limit, offset }) => {
 *         console.log(events)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/admin/events/queue' \
 *       -H 'Authorization: Bearer {access_token}'
 * tags:
 *   - Events
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           allOf:
 *             - type: object
 *               description: SUMMARY
 *               required:
 *                 - limit
 *                 - offset
 *                 - count
 *               properties:
 *                 limit:
 *                   type: number
 *                   title: limit
 *                   description: The maximum number of items retrieved.
 *                 offset:
 *                   type: number
 *                   title: offset
 *                   description: The number of items to skip before retrieving the returned items.
 *                 count:
 *                   type: number
 *                   title: count
 *                   description: The total number of items.
 *                 estimate_count:
 *                   type: number
 *                   title: estimate_count
 *                   description: The event's estimate count.
 *                   deprecated: true
 *                   x-featureFlag: index_engine
 *             - type: object
 *               description: SUMMARY
 *               required:
 *                 - events
 *               properties:
 *                 events:
 *                   type: array
 *                   description: The event's events.
 *                   items:
 *                     $ref: "#/components/schemas/AdminQueuedEvent"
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
 * x-allowed:
 *   - id
 * x-since: 2.26.0
 * 
*/

