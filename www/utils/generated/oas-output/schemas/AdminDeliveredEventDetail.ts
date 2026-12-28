/**
 * @schema AdminDeliveredEventDetail
 * type: object
 * description: The delivered event's details, including its subscribers and data.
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
 *     description: The event's subscribers and their statuses.
 *     items:
 *       $ref: "#/components/schemas/AdminDeliveredEventSubscriber"
 *   data:
 *     description: The event's data payload. Values that may be sensitive are replaced with `[hidden]`.
 *   errors:
 *     type: array
 *     description: The error of each subscriber that failed in the last failed attempt. It's empty if no attempt failed.
 *     items:
 *       $ref: "#/components/schemas/AdminFailedEventError"
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The date the event was created.
 *   delivered_at:
 *     type: string
 *     title: delivered_at
 *     description: The date the event was delivered.
 *   expires_at:
 *     type: string
 *     title: expires_at
 *     description: The date the delivered event can be deleted. It's deleted within a few minutes after this date.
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
 *     description: The number of failed attempts before the event was delivered.
 *   max_attempts:
 *     type: number
 *     title: max_attempts
 *     description: The maximum number of delivery attempts.
 *   ordering_key:
 *     type: string
 *     title: ordering_key
 *     description: The event's ordering key. Events with the same ordering key are delivered one at a time, in order.
 *   completed_subscriber_ids:
 *     type: array
 *     description: The IDs of the subscribers that succeeded. It's empty when the worker that delivered the event had no subscribers registered for it.
 *     items:
 *       type: string
 *       title: completed_subscriber_ids
 *       description: A subscriber's ID.
 * 
*/

