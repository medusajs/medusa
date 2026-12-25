/**
 * @schema AdminFailedEventError
 * type: object
 * description: The error that the subscriber failed with.
 * x-schemaName: AdminFailedEventError
 * required:
 *   - stack
 *   - subscriber_id
 *   - message
 * properties:
 *   stack:
 *     type: string
 *     title: stack
 *     description: The error's stack trace. It's `null` when the error has none, or when the user doesn't have the `event_payload:read` policy.
 *   subscriber_id:
 *     type: string
 *     title: subscriber_id
 *     description: The ID of the subscriber that failed. It's `null` if the subscriber was registered without an ID.
 *   message:
 *     type: string
 *     title: message
 *     description: The error's message.
 * 
*/

