/**
 * @schema AdminRetryFailedEventsResponse
 * type: object
 * description: The result of retrying the failed events.
 * x-schemaName: AdminRetryFailedEventsResponse
 * required:
 *   - retried_count
 *   - skipped_count
 *   - error
 * properties:
 *   retried_count:
 *     type: number
 *     title: retried_count
 *     description: The number of events queued for delivery again.
 *   skipped_count:
 *     type: number
 *     title: skipped_count
 *     description: The number of events that remain failed, either because they have no subscriber to run, an event with the same deduplication ID is already queued, or queueing them failed.
 *   error:
 *     type: string
 *     title: error
 *     description: The reason some events couldn't be retried. It's `null` when nothing went wrong.
 * 
*/

