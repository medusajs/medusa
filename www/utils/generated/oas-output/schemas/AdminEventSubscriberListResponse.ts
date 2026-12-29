/**
 * @schema AdminEventSubscriberListResponse
 * type: object
 * description: The list of event subscribers.
 * x-schemaName: AdminEventSubscriberListResponse
 * required:
 *   - subscribers
 *   - count
 * properties:
 *   subscribers:
 *     type: array
 *     description: The list of event subscribers.
 *     items:
 *       $ref: "#/components/schemas/AdminEventSubscriber"
 *   count:
 *     type: number
 *     title: count
 *     description: The total number of subscribers.
 * 
*/

