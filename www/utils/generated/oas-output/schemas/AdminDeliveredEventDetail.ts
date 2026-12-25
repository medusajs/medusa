/**
 * @schema AdminDeliveredEventDetail
 * type: object
 * description: The event's details.
 * x-schemaName: AdminDeliveredEventDetail
 * required:
 *   - subscribers
 *   - data
 *   - errors
 *   - created_at
 *   - delivered_at
 *   - expires_at
 *   - id
 *   - name
 *   - failed_attempts
 *   - max_attempts
 *   - ordering_key
 *   - completed_subscriber_ids
 * properties:
 *   subscribers:
 *     type: array
 *     description: The event's subscribers.
 *     items:
 *       $ref: "#/components/schemas/AdminDeliveredEventSubscriber"
 *   data: {}
 *   errors:
 *     type: array
 *     description: |-
 *       The failure of each subscriber in the last failed attempt, if there was
 *       one.
 *     items:
 *       $ref: "#/components/schemas/AdminFailedEventError"
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The event's created at.
 *   delivered_at:
 *     type: string
 *     title: delivered_at
 *     description: The event's delivered at.
 *   expires_at:
 *     type: string
 *     title: expires_at
 *     description: When the event can be deleted. It's deleted within a few minutes after.
 *   id:
 *     type: string
 *     title: id
 *     description: The event's ID.
 *   name:
 *     type: string
 *     title: name
 *     description: The event's name.
 *   failed_attempts:
 *     type: number
 *     title: failed_attempts
 *     description: Attempts that failed before the one that delivered it.
 *   max_attempts:
 *     type: number
 *     title: max_attempts
 *     description: The event's max attempts.
 *   ordering_key:
 *     type: string
 *     title: ordering_key
 *     description: The event's ordering key.
 *   completed_subscriber_ids:
 *     type: array
 *     description: |-
 *       Subscribers that succeeded. It's empty when the worker that delivered it
 *       registered none for the event.
 *     items:
 *       type: string
 *       title: completed_subscriber_ids
 *       description: The completed subscriber id's completed subscriber ids.
 * 
*/

