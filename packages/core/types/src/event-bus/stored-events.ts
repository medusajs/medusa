import { OperatorMap } from "../dal"

/**
 * A subscriber registered on this instance.
 */
export type EventSubscriberDTO = {
  /**
   * The subscriber's ID. It's `null` for a subscriber registered without one,
   * whose generated ID differs in every process.
   */
  id: string | null
  /**
   * The events it listens to. `*` is every event.
   */
  events: string[]
  /**
   * The application file, or the package, that registered it.
   */
  source: string | null
  /**
   * Whether it runs on the instance that emits the event, instead of through
   * the queue. The event bus doesn't store its events or failures.
   */
  in_process: boolean
}

/**
 * The last failure of one subscriber of an event.
 */
export type EventSubscriberErrorDTO = {
  /**
   * The subscriber's ID. It's `null` for a subscriber registered without one.
   */
  subscriber_id: string | null
  message: string
  stack: string | null
}

/**
 * An event whose delivery failed for good.
 */
export type FailedEventDTO = {
  id: string
  name: string
  /**
   * Failed attempts. It's `0` when the event's workers stopped during delivery.
   */
  attempts: number
  max_attempts: number
  ordering_key: string | null
  /**
   * Subscribers that succeeded. A retry skips them.
   */
  completed_subscriber_ids: string[]
  /**
   * The failure of each subscriber in the last attempt. It's empty when the
   * event's workers stopped during delivery.
   */
  errors: EventSubscriberErrorDTO[]
  /**
   * The failures as one text.
   */
  last_error: string | null
  /**
   * Failed subscribers that are no longer registered for the event.
   */
  missing_subscriber_ids: string[]
  /**
   * Whether a retry has a subscriber to run. Without one, it would drop the
   * event as delivered. It's `true` when a subscriber without an ID failed, as
   * whether that one is still registered can't be told.
   */
  can_retry: boolean
  created_at: Date
  failed_at: Date
  /**
   * When the event is deleted.
   */
  expires_at: Date
}

/**
 * A failed event with what its subscribers receive. The data can hold secrets,
 * such as a password reset token.
 */
export type FailedEventWithPayloadDTO = FailedEventDTO & {
  data: unknown
  metadata: Record<string, unknown> | null
}

/**
 * An event that was delivered, kept for the event bus's retention period.
 */
export type DeliveredEventDTO = {
  id: string
  name: string
  /**
   * Attempts that failed before the one that delivered it.
   */
  failed_attempts: number
  max_attempts: number
  ordering_key: string | null
  /**
   * Subscribers that succeeded. It's empty when the worker that delivered it
   * registered none for the event.
   */
  completed_subscriber_ids: string[]
  /**
   * The failure of each subscriber in the last failed attempt, if there was
   * one.
   */
  errors: EventSubscriberErrorDTO[]
  created_at: Date
  delivered_at: Date
  /**
   * When the event can be deleted. It's deleted within a few minutes after.
   */
  expires_at: Date
}

/**
 * A delivered event with what its subscribers received. The data can hold
 * secrets, such as a password reset token.
 */
export type DeliveredEventWithPayloadDTO = DeliveredEventDTO & {
  data: unknown
  metadata: Record<string, unknown> | null
}

export type FinishedEventDateRange = Pick<
  OperatorMap<string>,
  "$gt" | "$gte" | "$lt" | "$lte"
>

export type FilterableDeliveredEventProps = {
  id?: string | string[]
  name?: string | string[]
  /**
   * The IDs of subscribers that succeeded.
   */
  subscriber_id?: string | string[]
  delivered_at?: FinishedEventDateRange
}

export type FilterableFailedEventProps = {
  id?: string | string[]
  name?: string | string[]
  /**
   * The IDs of subscribers that failed.
   */
  subscriber_id?: string | string[]
  failed_at?: FinishedEventDateRange
}

/**
 * What a stored event that didn't fail is waiting for:
 *
 * - `delivering`: its subscribers are running.
 * - `ready`: the next free worker.
 * - `retrying`: the time of its next attempt.
 * - `scheduled`: the time it was delayed to.
 * - `blocked`: an earlier event with the same ordering key.
 * - `held`: the release of its group, such as when its workflow finishes.
 */
export type QueuedEventState =
  "delivering" | "ready" | "retrying" | "scheduled" | "blocked" | "held"

export type QueuedEventDTO = {
  id: string
  name: string
  state: QueuedEventState
  /**
   * Failed attempts.
   */
  attempts: number
  max_attempts: number
  ordering_key: string | null
  created_at: Date
  /**
   * When a `ready` event became due, or a `retrying` or `scheduled` one will
   * be. It's `null` in other states.
   */
  due_at: Date | null
}

export type FilterableQueuedEventProps = {
  name?: string | string[]
  state?: QueuedEventState | QueuedEventState[]
  ordering_key?: string | string[]
}

export type EventQueueSummaryDTO = {
  /**
   * The number of events in each state.
   */
  states: Record<QueuedEventState, number>
  /**
   * How long the oldest `ready` event has waited, in milliseconds. It's `null`
   * when none is ready.
   */
  oldest_ready_ms: number | null
  /**
   * The number of failed events.
   */
  failed: number
  /**
   * The names of the failed events, each once.
   */
  failed_event_names: string[]
  /**
   * How many minutes delivered events are kept. It's `null` when they are
   * deleted once delivered.
   */
  delivered_retention_minutes: number | null
}

export type RetryFailedEventsPreviewDTO = {
  /**
   * The number of failed events selected.
   */
  count: number
  /**
   * How many of them have a subscriber to run. The rest stay failed.
   */
  retryable_count: number
  /**
   * The failed subscribers of the events that stay failed, which are no longer
   * registered.
   */
  missing_subscriber_ids: string[]
  /**
   * The failed subscribers of the events that can be retried, which are no
   * longer registered. They never handle these events once the retry succeeds.
   */
  dropped_subscriber_ids: string[]
  /**
   * How many of the events to retry had a subscriber fail that has no ID and
   * isn't registered on this instance. If no worker registers it either, it
   * never handles them, and an event with no other subscriber left is deleted.
   */
  unverified_count: number
}

export type RetryFailedEventsResultDTO = {
  retried_count: number
  /**
   * Events left failed: they have no subscriber to run, an event with the same
   * deduplication ID is already queued, or queueing them failed (see `error`).
   */
  skipped_count: number
  /**
   * Why some events couldn't be retried, such as a busy ordering key. It's
   * `null` when nothing went wrong.
   */
  error: string | null
}

/**
 * The methods of an event bus that stores its events until they are
 * delivered, and keeps those that fail. Only the Postgres event bus has them.
 */
export interface IEventBusStoredEvents {
  /**
   * Lists the events whose delivery failed for good, newest first, without
   * their payload. `take` is at most 500.
   */
  listAndCountFailedEvents(
    filters?: FilterableFailedEventProps,
    config?: { skip?: number; take?: number; order?: "ASC" | "DESC" }
  ): Promise<[FailedEventDTO[], number]>
  /**
   * Retrieves a failed event with its payload.
   */
  retrieveFailedEvent(id: string): Promise<FailedEventWithPayloadDTO>
  /**
   * Counts the failed events of each subscriber, by its ID.
   */
  countFailedEventsBySubscriber(): Promise<Record<string, number>>
  /**
   * Tells what `retryFailedEvents` would do, without doing it.
   */
  previewFailedEventsRetry(
    filters: FilterableFailedEventProps
  ): Promise<RetryFailedEventsPreviewDTO>
  /**
   * Queues the failed events that match for delivery again. Subscribers that
   * succeeded don't run again. An event with no subscriber left to run stays
   * failed, since delivering it would drop it.
   */
  retryFailedEvents(
    filters: FilterableFailedEventProps
  ): Promise<RetryFailedEventsResultDTO>
  /**
   * Deletes failed events. Returns the IDs deleted.
   */
  discardFailedEvents(ids: string[]): Promise<string[]>
  /**
   * Lists the delivered events that are still kept, newest first, without their
   * payload. `take` is at most 500.
   */
  listAndCountDeliveredEvents(
    filters?: FilterableDeliveredEventProps,
    config?: { skip?: number; take?: number; order?: "ASC" | "DESC" }
  ): Promise<[DeliveredEventDTO[], number]>
  /**
   * Retrieves a delivered event with its payload.
   */
  retrieveDeliveredEvent(id: string): Promise<DeliveredEventWithPayloadDTO>
  /**
   * Lists the stored events left to deliver, those closest to delivery first.
   * `take` is at most 500.
   */
  listAndCountQueuedEvents(
    filters?: FilterableQueuedEventProps,
    config?: { skip?: number; take?: number }
  ): Promise<[QueuedEventDTO[], number]>
  /**
   * Counts the stored events.
   */
  retrieveQueueSummary(): Promise<EventQueueSummaryDTO>
}
