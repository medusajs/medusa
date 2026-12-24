/**
 * @schema AdminFailedEventDetail
 * type: object
 * description: The event's details.
 * x-schemaName: AdminFailedEventDetail
 * required:
 *   - subscribers
 *   - data
 *   - created_at
 *   - failed_at
 *   - expires_at
 *   - id
 *   - name
 *   - attempts
 *   - max_attempts
 *   - ordering_key
 *   - completed_subscriber_ids
 *   - errors
 *   - last_error
 *   - missing_subscriber_ids
 *   - can_retry
 * properties:
 *   subscribers:
 *     type: array
 *     description: The event's subscribers.
 *     items:
 *       $ref: "#/components/schemas/AdminFailedEventSubscriber"
 *   data: {}
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The event's created at.
 *   failed_at:
 *     type: string
 *     title: failed_at
 *     description: When the last attempt failed.
 *   expires_at:
 *     type: string
 *     title: expires_at
 *     description: When the event is deleted.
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
 *     description: Failed attempts. It's `0` when the event's workers stopped during delivery.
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
 *     description: Subscribers that succeeded. A retry skips them.
 *     items:
 *       type: string
 *       title: completed_subscriber_ids
 *       description: The completed subscriber id's completed subscriber ids.
 *   errors:
 *     type: array
 *     description: |-
 *       The failure of each subscriber in the last attempt. It's empty when the
 *       event's workers stopped during delivery.
 *     items:
 *       type: object
 *       description: The error's errors.
 *       required:
 *         - subscriber_id
 *         - message
 *         - stack
 *       properties:
 *         subscriber_id:
 *           type: string
 *           title: subscriber_id
 *           description: The error's subscriber id.
 *         message:
 *           type: string
 *           title: message
 *           description: The error's message.
 *         stack:
 *           type: string
 *           title: stack
 *           description: The error's stack.
 *   last_error:
 *     type: string
 *     title: last_error
 *     description: The event's last error.
 *   missing_subscriber_ids:
 *     type: array
 *     description: Failed subscribers that are no longer registered for the event.
 *     items:
 *       type: string
 *       title: missing_subscriber_ids
 *       description: The missing subscriber id's missing subscriber ids.
 *   can_retry:
 *     type: boolean
 *     title: can_retry
 *     description: |-
 *       Whether a retry has a subscriber to run. Without one, it would drop the
 *       event as delivered. It's `true` when a subscriber without an ID failed, as
 *       whether that one is still registered can't be told.
 * 
*/

