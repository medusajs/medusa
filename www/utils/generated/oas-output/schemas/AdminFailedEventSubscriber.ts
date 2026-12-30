/**
 * @schema AdminFailedEventSubscriber
 * type: object
 * description: The details of a failed event's subscriber.
 * x-schemaName: AdminFailedEventSubscriber
 * required:
 *   - id
 *   - status
 *   - registered
 *   - source
 *   - error
 * properties:
 *   id:
 *     type: string
 *     title: id
 *     description: The subscriber's ID. It's `null` if the subscriber was registered without an ID.
 *   status:
 *     type: string
 *     description: The subscriber's status. `succeeded` means it won't run again on retry, `failed` means it failed in the last attempt, `unfinished` means it hasn't completed, such as when its worker
 *       stopped, and `not_run` means it was registered after the last attempt and will run on retry.
 *     enum:
 *       - succeeded
 *       - failed
 *       - unfinished
 *       - not_run
 *   registered:
 *     type: boolean
 *     title: registered
 *     description: Whether the subscriber is still registered for the event.
 *   source:
 *     type: string
 *     title: source
 *     description: The application file or package that registered the subscriber.
 *   error:
 *     type: object
 *     description: The error that the subscriber failed with.
 *     required:
 *       - stack
 *       - message
 *     properties:
 *       stack:
 *         type: string
 *         title: stack
 *         description: The error's stack trace. It's `null` when the error has none, or when the user doesn't have the `event_payload:read` policy.
 *       message:
 *         type: string
 *         title: message
 *         description: The error's message.
 * 
*/

