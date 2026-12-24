/**
 * @schema AdminEventSubscriberListResponse
 * type: object
 * description: SUMMARY
 * x-schemaName: AdminEventSubscriberListResponse
 * required:
 *   - subscribers
 *   - count
 * properties:
 *   subscribers:
 *     type: array
 *     description: The event's subscribers.
 *     items:
 *       $ref: "#/components/schemas/AdminEventSubscriber"
 *   count:
 *     type: number
 *     title: count
 *     description: The event's count.
 * 
*/

