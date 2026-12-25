/**
 * @oas [get] /admin/events/queue
 * operationId: GetEventsQueue
 * summary: List Queued Events
 * description: Retrieve a list of stored events that haven't failed, with those closest to delivery first. The events can be filtered by fields such as `name` or `state`. The events can also be
 *   paginated. This API route only works with the Postgres Event Module.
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
 *           description: Filter by an event's name.
 *         - type: array
 *           description: Filter by event names.
 *           items:
 *             type: string
 *             title: name
 *             description: An event's name.
 *   - name: state
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           description: Filter by an event's state.
 *           enum:
 *             - ready
 *             - delivering
 *             - retrying
 *             - scheduled
 *             - blocked
 *             - held
 *         - type: array
 *           description: Filter by event states.
 *           items:
 *             type: string
 *             description: An event's state.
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
 *           description: Filter by an ordering key. Events with the same ordering key are delivered one at a time, in order.
 *         - type: array
 *           description: Filter by ordering keys. Events with the same ordering key are delivered one at a time, in order.
 *           items:
 *             type: string
 *             title: ordering_key
 *             description: An ordering key.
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
 *               description: The pagination details.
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
 *                   description: The estimated total number of items.
 *                   deprecated: true
 *                   x-featureFlag: index_engine
 *             - type: object
 *               description: The paginated list of queued events.
 *               required:
 *                 - events
 *               properties:
 *                 events:
 *                   type: array
 *                   description: The list of queued events.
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

