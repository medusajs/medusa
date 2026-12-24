import {
  RetryFailedEventsPreviewDTO,
  RetryFailedEventsResultDTO,
} from "../../../event-bus"
import { PaginatedResponse } from "../../common"
import {
  AdminDeliveredEvent,
  AdminDeliveredEventDetail,
  AdminDeliveredEventPayload,
  AdminEventQueueSummary,
  AdminEventSubscriber,
  AdminFailedEvent,
  AdminFailedEventDetail,
  AdminFailedEventPayload,
  AdminQueuedEvent,
} from "./entities"

export interface AdminEventSummaryResponse {
  /**
   * The stored events, or `null` when the event bus in use doesn't store them.
   * Only the Postgres Event Module does.
   */
  summary: AdminEventQueueSummary | null
}

export type AdminFailedEventListResponse = PaginatedResponse<{
  events: AdminFailedEvent[]
}>

export interface AdminFailedEventResponse {
  event: AdminFailedEventDetail
}

export interface AdminFailedEventPayloadResponse {
  payload: AdminFailedEventPayload
}

export type AdminDeliveredEventListResponse = PaginatedResponse<{
  events: AdminDeliveredEvent[]
}>

export interface AdminDeliveredEventResponse {
  event: AdminDeliveredEventDetail
}

export interface AdminDeliveredEventPayloadResponse {
  payload: AdminDeliveredEventPayload
}

export interface AdminRetryFailedEventsPreviewResponse extends RetryFailedEventsPreviewDTO {}

export interface AdminRetryFailedEventsResponse extends RetryFailedEventsResultDTO {}

export interface AdminDiscardFailedEventsResponse {
  /**
   * The IDs of the deleted events.
   */
  ids: string[]
  object: "event"
  deleted: true
}

export type AdminQueuedEventListResponse = PaginatedResponse<{
  events: AdminQueuedEvent[]
}>

export interface AdminEventSubscriberListResponse {
  subscribers: AdminEventSubscriber[]
  count: number
}
