/**
 * @schema AdminEventSubscriber
 * type: object
 * description: The subscriber's subscribers.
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
 *     description: |-
 *       Whether it's registered on the instance that answered. A subscriber that
 *       isn't is listed because failed events still name it.
 *   failed_count:
 *     type: number
 *     title: failed_count
 *     description: |-
 *       How many failed events it failed. It's `0` when the event bus doesn't
 *       store failed events.
 *   id:
 *     type: string
 *     title: id
 *     description: The subscriber's ID.
 *   events:
 *     type: array
 *     description: The events it listens to. `*` is every event.
 *     items:
 *       type: string
 *       title: events
 *       description: The event's events.
 *   source:
 *     type: string
 *     title: source
 *     description: The subscriber's source.
 *   in_process:
 *     type: boolean
 *     title: in_process
 *     description: |-
 *       Whether it runs on the instance that emits the event, instead of through
 *       the queue. The event bus doesn't store its events or failures.
 * 
*/

