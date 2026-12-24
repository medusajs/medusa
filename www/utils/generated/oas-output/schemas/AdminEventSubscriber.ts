/**
 * @schema AdminEventSubscriber
 * type: object
 * description: The event subscriber's details.
 * x-schemaName: AdminEventSubscriber
 * required:
 *   - registered
 *   - failed_count
 *   - id
 *   - events
 *   - source
 *   - in_process
 * properties:
 *   registered:
 *     type: boolean
 *     title: registered
 *     description: Whether the subscriber is registered on the Medusa instance that handled the request. Unregistered subscribers are listed if they still have failed events.
 *   failed_count:
 *     type: number
 *     title: failed_count
 *     description: The number of failed events that the subscriber failed to handle. It's `0` when the Event Module Provider doesn't store failed events.
 *   id:
 *     type: string
 *     title: id
 *     description: The subscriber's ID. It's `null` if the subscriber was registered without an ID.
 *   events:
 *     type: array
 *     description: The names of the events the subscriber listens to. `*` means every event.
 *     items:
 *       type: string
 *       title: events
 *       description: An event's name.
 *   source:
 *     type: string
 *     title: source
 *     description: The application file or package that registered the subscriber.
 *   in_process:
 *     type: boolean
 *     title: in_process
 *     description: Whether the subscriber runs on the instance that emits the event, instead of through the queue. The events and failures of these subscribers aren't stored.
 * 
*/

