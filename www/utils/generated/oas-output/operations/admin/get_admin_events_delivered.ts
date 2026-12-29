/**
 * @oas [get] /admin/events/delivered
 * operationId: GetEventsDelivered
 * summary: List Delivered Events
 * description: Retrieve a list of delivered events that are still kept. The events can be filtered by fields such as `id`. The events can also be sorted or paginated. This API route only works with the
 *   Postgres Event Module, which only keeps delivered events if its `deliveredRetentionMinutes` option is set.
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
 *   - name: id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: id
 *           description: Filter by an event's ID.
 *         - type: array
 *           description: Filter by event IDs.
 *           items:
 *             type: string
 *             title: id
 *             description: An event's ID.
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
 *   - name: subscriber_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: subscriber_id
 *           description: Filter by the ID of a subscriber that succeeded.
 *         - type: array
 *           description: Filter by the IDs of subscribers that succeeded.
 *           items:
 *             type: string
 *             title: subscriber_id
 *             description: A subscriber's ID.
 *   - name: order
 *     in: query
 *     description: The field to sort the events by. It can be `delivered_at` for the oldest deliveries first, or `-delivered_at` for the newest first. By default, it's `-delivered_at`.
 *     required: false
 *     schema:
 *       type: string
 *       title: order
 *       description: The field to sort the events by. It can be `delivered_at` for the oldest deliveries first, or `-delivered_at` for the newest first. By default, it's `-delivered_at`.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: delivered_at
 *     in: query
 *     description: A date range filter, with dates as ISO 8601 strings.
 *     required: false
 *     schema:
 *       type: object
 *       description: A date range filter, with dates as ISO 8601 strings.
 *       x-schemaName: AdminFailedEventDateRange
 *       properties:
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than this parameter. Useful for numbers and dates only.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to this parameter. Useful for numbers and dates only.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than this parameter. Useful for numbers and dates only.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to this parameter. Useful for numbers and dates only.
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
 *       sdk.admin.event.listDelivered({
 *         name: "order.placed",
 *         limit: 10,
 *         offset: 0,
 *       })
 *       .then(({ events, count, limit, offset }) => {
 *         console.log(events)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/admin/events/delivered' \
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
 *               description: The paginated list of delivered events.
 *               required:
 *                 - events
 *               properties:
 *                 events:
 *                   type: array
 *                   description: The list of delivered events.
 *                   items:
 *                     $ref: "#/components/schemas/AdminDeliveredEvent"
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
 *   - delivered_at
 * x-since: 2.26.0
 * 
*/

