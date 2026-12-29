import { AdminQueuedEventState } from "./entities"

/**
 * A date range filter, with dates as ISO 8601 strings.
 */
export interface AdminFailedEventDateRange {
  $gt?: string
  $gte?: string
  $lt?: string
  $lte?: string
}

export interface AdminFailedEventFilters {
  /**
   * Filter by event IDs.
   */
  id?: string | string[]
  /**
   * Filter by event names.
   */
  name?: string | string[]
  /**
   * Filter by the IDs of the subscribers that failed.
   */
  subscriber_id?: string | string[]
  /**
   * Filter by when the event failed.
   */
  failed_at?: AdminFailedEventDateRange
}

export interface AdminFailedEventListParams extends AdminFailedEventFilters {
  /**
   * At most 500.
   */
  limit?: number
  offset?: number
  /**
   * @defaultValue `-failed_at`
   */
  order?: "failed_at" | "-failed_at"
}

export interface AdminDeliveredEventListParams {
  /**
   * At most 500.
   */
  limit?: number
  offset?: number
  /**
   * Filter by event IDs.
   */
  id?: string | string[]
  /**
   * Filter by event names.
   */
  name?: string | string[]
  /**
   * Filter by the IDs of the subscribers that succeeded.
   */
  subscriber_id?: string | string[]
  /**
   * Filter by when the event was delivered.
   */
  delivered_at?: AdminFailedEventDateRange
  /**
   * @defaultValue `-delivered_at`
   */
  order?: "delivered_at" | "-delivered_at"
}

export interface AdminQueuedEventListParams {
  /**
   * At most 500.
   */
  limit?: number
  offset?: number
  /**
   * Filter by event names.
   */
  name?: string | string[]
  /**
   * Filter by what the events wait for.
   */
  state?: AdminQueuedEventState | AdminQueuedEventState[]
  /**
   * Filter by ordering keys.
   */
  ordering_key?: string | string[]
}
