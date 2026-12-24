/**
 * @schema AdminRetryFailedEventsPreviewResponse
 * type: object
 * description: SUMMARY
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
 *     description: How many of them have a subscriber to run. The rest stay failed.
 *   missing_subscriber_ids:
 *     type: array
 *     description: |-
 *       The failed subscribers of the events that stay failed, which are no longer
 *       registered.
 *     items:
 *       type: string
 *       title: missing_subscriber_ids
 *       description: The missing subscriber id's missing subscriber ids.
 *   dropped_subscriber_ids:
 *     type: array
 *     description: |-
 *       The failed subscribers of the events that can be retried, which are no
 *       longer registered. They never handle these events once the retry succeeds.
 *     items:
 *       type: string
 *       title: dropped_subscriber_ids
 *       description: The dropped subscriber id's dropped subscriber ids.
 *   unverified_count:
 *     type: number
 *     title: unverified_count
 *     description: |-
 *       How many of the events to retry had a subscriber fail that has no ID and
 *       isn't registered on this instance. If no worker registers it either, it
 *       never handles them, and an event with no other subscriber left is deleted.
 * 
*/

