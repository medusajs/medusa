/**
 * @schema AdminFailedEventFilters
 * type: object
 * description: The event's filters.
 * x-schemaName: AdminFailedEventFilters
 * properties:
 *   id:
 *     oneOf:
 *       - type: string
 *         title: id
 *         description: The filter's ID.
 *       - type: array
 *         description: The filter's ID.
 *         items:
 *           type: string
 *           title: id
 *           description: The id's ID.
 *   name:
 *     oneOf:
 *       - type: string
 *         title: name
 *         description: The filter's name.
 *       - type: array
 *         description: The filter's name.
 *         items:
 *           type: string
 *           title: name
 *           description: The name's details.
 *   subscriber_id:
 *     oneOf:
 *       - type: string
 *         title: subscriber_id
 *         description: The filter's subscriber id.
 *       - type: array
 *         description: The filter's subscriber id.
 *         items:
 *           type: string
 *           title: subscriber_id
 *           description: The subscriber id's details.
 *   failed_at:
 *     $ref: "#/components/schemas/AdminFailedEventDateRange"
 * 
*/

