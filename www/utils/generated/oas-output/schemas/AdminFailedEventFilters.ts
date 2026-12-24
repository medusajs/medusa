/**
 * @schema AdminFailedEventFilters
 * type: object
 * description: The filters to select failed events by.
 * x-schemaName: AdminFailedEventFilters
 * properties:
 *   id:
 *     oneOf:
 *       - type: string
 *         title: id
 *         description: Filter by an event's ID.
 *       - type: array
 *         description: Filter by event IDs.
 *         items:
 *           type: string
 *           title: id
 *           description: An event's ID.
 *   name:
 *     oneOf:
 *       - type: string
 *         title: name
 *         description: Filter by an event's name.
 *       - type: array
 *         description: Filter by event names.
 *         items:
 *           type: string
 *           title: name
 *           description: An event's name.
 *   subscriber_id:
 *     oneOf:
 *       - type: string
 *         title: subscriber_id
 *         description: Filter by the ID of a subscriber that failed.
 *       - type: array
 *         description: Filter by the IDs of subscribers that failed.
 *         items:
 *           type: string
 *           title: subscriber_id
 *           description: A subscriber's ID.
 *   failed_at:
 *     $ref: "#/components/schemas/AdminFailedEventDateRange"
 * 
*/

