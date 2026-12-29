/**
 * @schema AdminRetryFailedEventsPreviewResponse
 * type: object
 * description: The preview of retrying the failed events.
 * x-schemaName: AdminRetryFailedEventsPreviewResponse
 * required:
 *   - count
 *   - retryable_count
 *   - missing_subscriber_ids
 *   - dropped_subscriber_ids
 *   - unverified_count
 * properties:
 *   count:
 *     type: number
 *     title: count
 *     description: The number of failed events selected.
 *   retryable_count:
 *     type: number
 *     title: retryable_count
 *     description: The number of selected events that have a subscriber to run. The rest remain failed.
 *   missing_subscriber_ids:
 *     type: array
 *     description: The IDs of the unregistered subscribers of the events that will remain failed.
 *     items:
 *       type: string
 *       title: missing_subscriber_ids
 *       description: A subscriber's ID.
 *   dropped_subscriber_ids:
 *     type: array
 *     description: The IDs of the unregistered subscribers of the events that can be retried. These subscribers never handle the events once the retry succeeds.
 *     items:
 *       type: string
 *       title: dropped_subscriber_ids
 *       description: A subscriber's ID.
 *   unverified_count:
 *     type: number
 *     title: unverified_count
 *     description: The number of events to retry that have a failed subscriber without an ID that isn't registered on this instance. If no worker registers the subscriber either, it never handles the
 *       events, and events with no other subscriber left are deleted.
 * 
*/

