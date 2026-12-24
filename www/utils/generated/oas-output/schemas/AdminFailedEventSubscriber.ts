/**
 * @schema AdminFailedEventSubscriber
 * type: object
 * description: The subscriber's subscribers.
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
 *     description: The subscriber's ID.
 *   status:
 *     type: string
 *     description: The subscriber's status.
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
 *     description: The subscriber's source.
 *   error:
 *     $ref: "#/components/schemas/AdminFailedEventError"
 * 
*/

