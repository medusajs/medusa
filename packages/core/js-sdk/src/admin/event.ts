import { HttpTypes } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class Event {
  /**
   * @ignore
   */
  private client: Client
  /**
   * @ignore
   */
  constructor(client: Client) {
    this.client = client
  }

  /**
   * This method retrieves how many events are queued and failed. It sends a
   * request to the Get Event Summary API route. `summary` is `null` when the
   * event bus in use doesn't store events: only the Postgres Event Module does,
   * and the methods for failed and queued events fail with any other.
   *
   * @param headers - Headers to pass in the request.
   * @returns The number of events in each state.
   *
   * @example
   * sdk.admin.event.retrieveSummary()
   * .then(({ summary }) => {
   *   console.log(summary)
   * })
   *
   * @since 2.26.0
   */
  async retrieveSummary(headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminEventSummaryResponse>(
      `/admin/events/summary`,
      { headers }
    )
  }

  /**
   * This method retrieves a paginated list of events whose delivery failed for
   * good, newest first. It sends a request to the List Failed Events API route.
   *
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of failed events.
   *
   * @example
   * sdk.admin.event.listFailed({
   *   name: "order.placed",
   *   limit: 10,
   *   offset: 0,
   * })
   * .then(({ events, count, limit, offset }) => {
   *   console.log(events)
   * })
   *
   * @since 2.26.0
   */
  async listFailed(
    query?: HttpTypes.AdminFailedEventListParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminFailedEventListResponse>(
      `/admin/events/failed`,
      { query, headers }
    )
  }

  /**
   * This method retrieves a failed event with what became of each of its
   * subscribers. Values of its data that could be sensitive are hidden. It sends
   * a request to the Get Failed Event API route.
   *
   * @param id - The event's ID.
   * @param headers - Headers to pass in the request.
   * @returns The failed event's details.
   *
   * @example
   * sdk.admin.event.retrieveFailed("evbus_123")
   * .then(({ event }) => {
   *   console.log(event)
   * })
   *
   * @since 2.26.0
   */
  async retrieveFailed(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminFailedEventResponse>(
      `/admin/events/failed/${encodeURIComponent(id)}`,
      { headers }
    )
  }

  /**
   * This method retrieves the data and metadata of a failed event, with nothing
   * hidden. It sends a request to the Get Failed Event Payload API route, which
   * is recorded in the audit logs.
   *
   * @param id - The event's ID.
   * @param headers - Headers to pass in the request.
   * @returns The failed event's payload.
   *
   * @example
   * sdk.admin.event.retrieveFailedPayload("evbus_123")
   * .then(({ payload }) => {
   *   console.log(payload)
   * })
   *
   * @since 2.26.0
   */
  async retrieveFailedPayload(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminFailedEventPayloadResponse>(
      `/admin/events/failed/${encodeURIComponent(id)}/payload`,
      { headers }
    )
  }

  /**
   * This method tells how many failed events a retry would deliver again,
   * without retrying them. It sends a request to the Preview Failed Events Retry
   * API route.
   *
   * @param body - The failed events to select.
   * @param headers - Headers to pass in the request.
   * @returns How many events can be retried.
   *
   * @example
   * sdk.admin.event.previewRetry({ all: true })
   * .then(({ count, retryable_count, missing_subscriber_ids }) => {
   *   console.log(count, retryable_count, missing_subscriber_ids)
   * })
   *
   * @since 2.26.0
   */
  async previewRetry(
    body: HttpTypes.AdminRetryFailedEvents,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminRetryFailedEventsPreviewResponse>(
      `/admin/events/failed/retry/preview`,
      { method: "POST", body, headers }
    )
  }

  /**
   * This method queues failed events for delivery again. Subscribers that
   * succeeded don't run again, and an event with no subscriber left to run stays
   * failed. It sends a request to the Retry Failed Events API route.
   *
   * @param body - The failed events to retry.
   * @param headers - Headers to pass in the request.
   * @returns How many events were retried and skipped.
   *
   * @example
   * To retry specific events:
   *
   * ```ts
   * sdk.admin.event.retry({ filters: { id: ["evbus_123"] } })
   * .then(({ retried_count, skipped_count }) => {
   *   console.log(retried_count, skipped_count)
   * })
   * ```
   *
   * To retry all failed events:
   *
   * ```ts
   * sdk.admin.event.retry({ all: true })
   * .then(({ retried_count, skipped_count }) => {
   *   console.log(retried_count, skipped_count)
   * })
   * ```
   *
   * @since 2.26.0
   */
  async retry(body: HttpTypes.AdminRetryFailedEvents, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminRetryFailedEventsResponse>(
      `/admin/events/failed/retry`,
      { method: "POST", body, headers }
    )
  }

  /**
   * This method deletes failed events, which can't be retried afterwards. It
   * sends a request to the Discard Failed Events API route.
   *
   * @param body - The IDs of the failed events.
   * @param headers - Headers to pass in the request.
   * @returns The IDs of the deleted events.
   *
   * @example
   * sdk.admin.event.discard({ ids: ["evbus_123"] })
   * .then(({ ids }) => {
   *   console.log(ids)
   * })
   *
   * @since 2.26.0
   */
  async discard(
    body: HttpTypes.AdminDiscardFailedEvents,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminDiscardFailedEventsResponse>(
      `/admin/events/failed/discard`,
      { method: "POST", body, headers }
    )
  }

  /**
   * This method retrieves a paginated list of delivered events that are still
   * kept, newest first. It sends a request to the List Delivered Events API
   * route. The list is empty unless the Postgres Event Module's
   * `deliveredRetentionMinutes` option is set.
   *
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of delivered events.
   *
   * @example
   * sdk.admin.event.listDelivered({
   *   name: "order.placed",
   *   limit: 10,
   *   offset: 0,
   * })
   * .then(({ events, count, limit, offset }) => {
   *   console.log(events)
   * })
   *
   * @since 2.26.0
   */
  async listDelivered(
    query?: HttpTypes.AdminDeliveredEventListParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminDeliveredEventListResponse>(
      `/admin/events/delivered`,
      { query, headers }
    )
  }

  /**
   * This method retrieves a delivered event with what became of each of its
   * subscribers. Values of its data that could be sensitive are hidden. It sends
   * a request to the Get Delivered Event API route.
   *
   * @param id - The event's ID.
   * @param headers - Headers to pass in the request.
   * @returns The delivered event's details.
   *
   * @example
   * sdk.admin.event.retrieveDelivered("evbus_123")
   * .then(({ event }) => {
   *   console.log(event)
   * })
   *
   * @since 2.26.0
   */
  async retrieveDelivered(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminDeliveredEventResponse>(
      `/admin/events/delivered/${encodeURIComponent(id)}`,
      { headers }
    )
  }

  /**
   * This method retrieves the data and metadata of a delivered event, with
   * nothing hidden. It sends a request to the Get Delivered Event Payload API
   * route, which is recorded in the audit logs.
   *
   * @param id - The event's ID.
   * @param headers - Headers to pass in the request.
   * @returns The delivered event's payload.
   *
   * @example
   * sdk.admin.event.retrieveDeliveredPayload("evbus_123")
   * .then(({ payload }) => {
   *   console.log(payload)
   * })
   *
   * @since 2.26.0
   */
  async retrieveDeliveredPayload(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminDeliveredEventPayloadResponse>(
      `/admin/events/delivered/${encodeURIComponent(id)}/payload`,
      { headers }
    )
  }

  /**
   * This method retrieves a paginated list of stored events left to deliver,
   * those closest to delivery first. It sends a request to the List Queued
   * Events API route.
   *
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of queued events.
   *
   * @example
   * sdk.admin.event.listQueued({ state: ["retrying", "scheduled"] })
   * .then(({ events, count, limit, offset }) => {
   *   console.log(events)
   * })
   *
   * @since 2.26.0
   */
  async listQueued(
    query?: HttpTypes.AdminQueuedEventListParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminQueuedEventListResponse>(
      `/admin/events/queue`,
      { query, headers }
    )
  }

  /**
   * This method retrieves the event subscribers registered on the instance that
   * answers, and those that failed events still name. It sends a request to the
   * List Event Subscribers API route, which works with every event bus.
   *
   * @param headers - Headers to pass in the request.
   * @returns The list of subscribers.
   *
   * @example
   * sdk.admin.event.listSubscribers()
   * .then(({ subscribers, count }) => {
   *   console.log(subscribers)
   * })
   *
   * @since 2.26.0
   */
  async listSubscribers(headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminEventSubscriberListResponse>(
      `/admin/events/subscribers`,
      { headers }
    )
  }
}
