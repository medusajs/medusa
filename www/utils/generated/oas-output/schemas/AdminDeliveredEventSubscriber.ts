/**
 * @schema AdminDeliveredEventSubscriber
 * type: object
 * description: The details of a delivered event's subscriber.
 * x-schemaName: AdminDeliveredEventSubscriber
 * required:
 *   - status
 *   - error
 *   - id
 *   - registered
 *   - source
 * properties:
 *   status:
 *     type: string
 *     description: The subscriber's status. `succeeded` means it handled the event, `failed` means it failed and never handled the event because it was no longer registered at the next attempt, and
 *       `not_run` means it's registered for the event now, but wasn't when the event was delivered.
 *     enum:
 *       - succeeded
 *       - failed
 *       - not_run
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
 *   id:
 *     type: string
 *     title: id
 *     description: The subscriber's ID. It's `null` if the subscriber was registered without an ID.
 *   registered:
 *     type: boolean
 *     title: registered
 *     description: Whether the subscriber is still registered for the event.
 *   source:
 *     type: string
 *     title: source
 *     description: The application file or package that registered the subscriber.
 * 
*/

