/**
 * @schema AdminEventQueueSummary
 * type: object
 * description: The summary of the stored events.
 * x-schemaName: AdminEventQueueSummary
 * required:
 *   - states
 *   - oldest_ready_ms
 *   - failed
 *   - failed_event_names
 *   - delivered_retention_minutes
 * properties:
 *   states:
 *     type: object
 *     description: The number of events in each state.
 *     required:
 *       - ready
 *       - delivering
 *       - retrying
 *       - scheduled
 *       - blocked
 *       - held
 *     properties:
 *       ready:
 *         type: number
 *         title: ready
 *         description: The number of events waiting for a free worker.
 *       delivering:
 *         type: number
 *         title: delivering
 *         description: The number of events whose subscribers are running.
 *       retrying:
 *         type: number
 *         title: retrying
 *         description: The number of events waiting for their next attempt.
 *       scheduled:
 *         type: number
 *         title: scheduled
 *         description: The number of events delayed to a later time.
 *       blocked:
 *         type: number
 *         title: blocked
 *         description: The number of events waiting for an earlier event with the same ordering key.
 *       held:
 *         type: number
 *         title: held
 *         description: The number of events waiting for the release of their group, such as when their workflow finishes.
 *   oldest_ready_ms:
 *     type: number
 *     title: oldest_ready_ms
 *     description: How long the oldest `ready` event has waited, in milliseconds. It's `null` when no event is ready.
 *   failed:
 *     type: number
 *     title: failed
 *     description: The number of failed events.
 *   failed_event_names:
 *     type: array
 *     description: The unique names of the failed events.
 *     items:
 *       type: string
 *       title: failed_event_names
 *       description: An event's name.
 *   delivered_retention_minutes:
 *     type: number
 *     title: delivered_retention_minutes
 *     description: The number of minutes that delivered events are kept. It's `null` when events are deleted once they're delivered.
 * 
*/

