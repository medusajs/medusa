/**
 * @schema AdminFailedEventDetail
 * type: object
 * description: The failed event's details, including its subscribers and data.
 * x-schemaName: AdminFailedEventDetail
 * required:
 *   - subscribers
 *   - data
 *   - created_at
 *   - failed_at
 *   - expires_at
 *   - id
 *   - name
 *   - errors
 *   - max_attempts
 *   - ordering_key
 *   - completed_subscriber_ids
 *   - attempts
 *   - last_error
 *   - missing_subscriber_ids
 *   - can_retry
 * properties:
 *   subscribers:
 *     type: array
 *     description: The event's subscribers and their statuses.
 *     items:
 *       $ref: "#/components/schemas/AdminFailedEventSubscriber"
 *   data:
 *     description: The event's data payload. Values that may be sensitive are replaced with `[hidden]`.
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The date the event was created.
 *   failed_at:
 *     type: string
 *     title: failed_at
 *     description: The date the event's last attempt failed.
 *   expires_at:
 *     type: string
 *     title: expires_at
 *     description: The date the failed event will be deleted.
 *   id:
 *     type: string
 *     title: id
 *     description: The event's ID.
 *   name:
 *     type: string
 *     title: name
 *     description: The event's name.
 *   attempts:
 *     type: number
 *     title: attempts
 *     description: The number of failed attempts. It's `0` when the event's workers stopped during delivery.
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
 *     description: The IDs of the subscribers that succeeded. They don't run again when the event is retried.
 *     items:
 *       type: string
 *       title: completed_subscriber_ids
 *       description: A subscriber's ID.
 *   errors:
 *     type: array
 *     description: The error of each subscriber that failed in the last attempt. It's empty when the event's workers stopped during delivery.
 *     items:
 *       type: object
 *       description: A subscriber's error.
 *       required:
 *         - subscriber_id
 *         - message
 *         - stack
 *       properties:
 *         subscriber_id:
 *           type: string
 *           title: subscriber_id
 *           description: The ID of the subscriber that failed. It's `null` if the subscriber was registered without an ID.
 *         message:
 *           type: string
 *           title: message
 *           description: The error's message.
 *         stack:
 *           type: string
 *           title: stack
 *           description: The error's stack trace. It's `null` when the error has none, or when the user doesn't have the `event_payload:read` policy.
 *   last_error:
 *     type: string
 *     title: last_error
 *     description: The errors of the last attempt, combined as text.
 *   missing_subscriber_ids:
 *     type: array
 *     description: The IDs of the failed subscribers that are no longer registered for the event.
 *     items:
 *       type: string
 *       title: missing_subscriber_ids
 *       description: A subscriber's ID.
 *   can_retry:
 *     type: boolean
 *     title: can_retry
 *     description: Whether the event has a subscriber to run when it's retried. It's also `true` when a subscriber without an ID failed, as it's not possible to check whether that subscriber is still registered.
 * 
*/

