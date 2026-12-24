import {
  DeliveredEventDTO,
  EventQueueSummaryDTO,
  EventSubscriberDTO,
  EventSubscriberErrorDTO,
  FailedEventDTO,
  QueuedEventDTO,
  QueuedEventState,
} from "../../../event-bus"

export type AdminQueuedEventState = QueuedEventState

export interface AdminFailedEventError extends EventSubscriberErrorDTO {
  /**
   * The error's stack trace. It's `null` when the error has none, or when the
   * user lacks the `event_payload:read` policy.
   */
  stack: string | null
}

export interface AdminFailedEvent extends Omit<
  FailedEventDTO,
  "created_at" | "failed_at" | "expires_at"
> {
  created_at: string
  /**
   * When the last attempt failed.
   */
  failed_at: string
  /**
   * When the event is deleted.
   */
  expires_at: string
}

/**
 * What became of one subscriber of a failed event:
 *
 * - `succeeded`: a retry doesn't run it again.
 * - `failed`: it failed in the last attempt.
 * - `unfinished`: it hasn't completed, such as when its worker stopped.
 * - `not_run`: it was registered after the last attempt. A retry runs it.
 */
export type AdminFailedEventSubscriberStatus =
  "succeeded" | "failed" | "unfinished" | "not_run"

export interface AdminFailedEventSubscriber {
  /**
   * The subscriber's ID, or `null` for one registered without an ID.
   */
  id: string | null
  status: AdminFailedEventSubscriberStatus
  /**
   * Whether the subscriber is still registered for the event.
   */
  registered: boolean
  source: string | null
  error: Pick<AdminFailedEventError, "message" | "stack"> | null
}

export interface AdminFailedEventDetail extends AdminFailedEvent {
  subscribers: AdminFailedEventSubscriber[]
  /**
   * The event's data. Every value that could be sensitive is replaced with
   * `[hidden]`.
   */
  data: unknown
}

export interface AdminDeliveredEvent extends Omit<
  DeliveredEventDTO,
  "errors" | "created_at" | "delivered_at" | "expires_at"
> {
  /**
   * The failure of each subscriber in the last failed attempt, if there was
   * one.
   */
  errors: AdminFailedEventError[]
  created_at: string
  delivered_at: string
  /**
   * When the event can be deleted. It's deleted within a few minutes after.
   */
  expires_at: string
}

/**
 * What became of one subscriber of a delivered event:
 *
 * - `succeeded`: it handled the event.
 * - `failed`: it failed and never handled the event, as it was no longer
 *   registered at the next attempt.
 * - `not_run`: it's registered for the event, but wasn't when the event was
 *   delivered.
 */
export type AdminDeliveredEventSubscriberStatus =
  "succeeded" | "failed" | "not_run"

export interface AdminDeliveredEventSubscriber extends Omit<
  AdminFailedEventSubscriber,
  "status" | "error"
> {
  status: AdminDeliveredEventSubscriberStatus
  /**
   * Its last failure, also when it succeeded in a later attempt.
   */
  error: AdminFailedEventSubscriber["error"]
}

export interface AdminDeliveredEventDetail extends AdminDeliveredEvent {
  subscribers: AdminDeliveredEventSubscriber[]
  /**
   * The event's data. Every value that could be sensitive is replaced with
   * `[hidden]`.
   */
  data: unknown
}

export interface AdminDeliveredEventPayload extends AdminFailedEventPayload {}

export interface AdminFailedEventPayload {
  data: unknown
  metadata: Record<string, unknown> | null
}

export interface AdminQueuedEvent extends Omit<
  QueuedEventDTO,
  "created_at" | "due_at"
> {
  created_at: string
  /**
   * When a `ready` event became due, or a `retrying` or `scheduled` one will
   * be. It's `null` in other states.
   */
  due_at: string | null
}

export interface AdminEventQueueSummary extends EventQueueSummaryDTO {}

export interface AdminEventSubscriber extends EventSubscriberDTO {
  /**
   * Whether it's registered on the instance that answered. A subscriber that
   * isn't is listed because failed events still name it.
   */
  registered: boolean
  /**
   * How many failed events it failed. It's `0` when the event bus doesn't
   * store failed events.
   */
  failed_count: number
}
