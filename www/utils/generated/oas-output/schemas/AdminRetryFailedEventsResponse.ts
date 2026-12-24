/**
 * @schema AdminRetryFailedEventsResponse
 * type: object
 * description: SUMMARY
 * x-schemaName: AdminRetryFailedEventsResponse
 * required:
 *   - retried_count
 *   - skipped_count
 *   - error
 * properties:
 *   retried_count:
 *     type: number
 *     title: retried_count
 *     description: The event's retried count.
 *   skipped_count:
 *     type: number
 *     title: skipped_count
 *     description: |-
 *       Events left failed: they have no subscriber to run, an event with the same
 *       deduplication ID is already queued, or queueing them failed (see `error`).
 *   error:
 *     type: string
 *     title: error
 *     description: The event's error.
 * 
*/

