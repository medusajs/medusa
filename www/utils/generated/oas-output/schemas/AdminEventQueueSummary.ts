/**
 * @schema AdminEventQueueSummary
 * type: object
 * description: The event's summary.
 * x-schemaName: AdminEventQueueSummary
 * required:
 *   - states
 *   - oldest_ready_ms
 *   - failed
 *   - failed_event_names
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
 *         description: The state's ready.
 *       delivering:
 *         type: number
 *         title: delivering
 *         description: The state's delivering.
 *       retrying:
 *         type: number
 *         title: retrying
 *         description: The state's retrying.
 *       scheduled:
 *         type: number
 *         title: scheduled
 *         description: The state's scheduled.
 *       blocked:
 *         type: number
 *         title: blocked
 *         description: The state's blocked.
 *       held:
 *         type: number
 *         title: held
 *         description: The state's held.
 *   oldest_ready_ms:
 *     type: number
 *     title: oldest_ready_ms
 *     description: The summary's oldest ready ms.
 *   failed:
 *     type: number
 *     title: failed
 *     description: The number of failed events.
 *   failed_event_names:
 *     type: array
 *     description: The names of the failed events, each once.
 *     items:
 *       type: string
 *       title: failed_event_names
 *       description: The failed event name's failed event names.
 * 
*/

