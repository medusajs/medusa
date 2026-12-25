/**
 * @schema AdminDeliveredEventSubscriber
 * type: object
 * description: The subscriber's subscribers.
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
 *     description: The subscriber's status.
 *     enum:
 *       - succeeded
 *       - failed
 *       - not_run
 *   error:
 *     $ref: "#/components/schemas/AdminFailedEventError"
 *   id:
 *     type: string
 *     title: id
 *     description: The subscriber's ID.
 *   registered:
 *     type: boolean
 *     title: registered
 *     description: Whether the subscriber is still registered for the event.
 *   source:
 *     type: string
 *     title: source
 *     description: The subscriber's source.
 * 
*/

