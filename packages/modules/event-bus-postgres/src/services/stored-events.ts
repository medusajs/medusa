import type { EventBusTypes, Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import {
  COUNT_FAILED,
  COUNT_FAILED_BY_SUBSCRIBER,
  COUNT_QUEUED,
  DISCARD_FAILED,
  FailedRow,
  GET_FAILED,
  LIST_QUEUED,
  listFailedSql,
  NOW,
  QUEUE_SUMMARY,
  QueuedRow,
  QueueSummaryRow,
  RETRY_CANDIDATES,
  RetryCandidateRow,
} from "./sql"

const DEFAULT_PAGE = 20
const MAX_PAGE = 500
const RETRY_BATCH_SIZE = 500
const DAY_MS = 24 * 60 * 60 * 1000

const DUE_STATES: EventBusTypes.QueuedEventState[] = [
  "queued",
  "retrying",
  "scheduled",
]

type StoredEventsOptions = {
  client: SqlClient
  logger: Logger
  retentionDays: number
  subscribersOf(eventName: string): EventBusTypes.SubscriberDescriptor[]
  /**
   * Returns the ids retried.
   */
  retry(ids: string[]): Promise<string[]>
}

/**
 * Reads the stored events for people, and retries or discards failed ones.
 */
export class StoredEvents {
  constructor(private readonly options: StoredEventsOptions) {}

  async listAndCountFailed(
    filters: EventBusTypes.FilterableFailedEventProps,
    config: { skip?: number; take?: number; order?: "ASC" | "DESC" }
  ): Promise<[EventBusTypes.FailedEventDTO[], number]> {
    const params = failedParams(filters)
    const [{ rows }, { rows: counts }] = await Promise.all([
      this.options.client.query<FailedRow>(
        listFailedSql(config.order === "ASC" ? "ASC" : "DESC"),
        [...params, ...pageParams(config)]
      ),
      this.options.client.query<{ count: number }>(COUNT_FAILED, params),
    ])
    return [rows.map((row) => this.#toFailedEvent(row)), counts[0].count]
  }

  async retrieveFailed(
    id: string
  ): Promise<EventBusTypes.FailedEventWithPayloadDTO> {
    const { rows } = await this.options.client.query<
      FailedRow & { data: unknown; metadata: Record<string, unknown> | null }
    >(GET_FAILED, [id])
    if (!rows.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Failed event with id: ${id} was not found`
      )
    }
    const [row] = rows
    return {
      ...this.#toFailedEvent(row),
      data: row.data,
      metadata: row.metadata,
    }
  }

  async countFailedBySubscriber(): Promise<Record<string, number>> {
    const { rows } = await this.options.client.query<{
      id: string
      count: number
    }>(COUNT_FAILED_BY_SUBSCRIBER)
    return Object.fromEntries(rows.map(({ id, count }) => [id, count]))
  }

  async previewRetry(
    filters: EventBusTypes.FilterableFailedEventProps
  ): Promise<EventBusTypes.RetryFailedEventsPreviewDTO> {
    let count = 0
    let retryableCount = 0
    const missing = new Set<string>()
    const dropped = new Set<string>()
    for await (const batch of this.#retryCandidates(filters)) {
      for (const row of batch) {
        count++
        const canRetry = this.#canRetry(row)
        if (canRetry) {
          retryableCount++
        }
        for (const id of this.#missingSubscribers(row)) {
          ;(canRetry ? dropped : missing).add(id)
        }
      }
    }
    return {
      count,
      retryable_count: retryableCount,
      missing_subscriber_ids: [...missing].sort(),
      dropped_subscriber_ids: [...dropped].sort(),
    }
  }

  async retryFailed(
    filters: EventBusTypes.FilterableFailedEventProps
  ): Promise<EventBusTypes.RetryFailedEventsResultDTO> {
    let count = 0
    let retriedCount = 0
    let failure: unknown
    for await (const batch of this.#retryCandidates(filters)) {
      count += batch.length
      const ids = batch.filter((row) => this.#canRetry(row)).map(({ id }) => id)
      try {
        retriedCount += (await this.options.retry(ids)).length
      } catch (error) {
        // Such as a busy ordering key. Others may still be retried, and part of
        // these were.
        failure ??= error
        this.options.logger.warn(
          `Event bus: could not retry all failed events: ${error instanceof Error ? error.message : error}`
        )
        const { rows } = await this.options.client.query<{ count: number }>(
          COUNT_FAILED,
          failedParams({ id: ids })
        )
        retriedCount += ids.length - rows[0].count
      }
    }
    if (failure && !retriedCount) {
      throw failure
    }
    return { retried_count: retriedCount, skipped_count: count - retriedCount }
  }

  async discardFailed(ids: string[]): Promise<string[]> {
    if (!ids.length) {
      return []
    }
    const { rows } = await this.options.client.query<{ id: string }>(
      DISCARD_FAILED,
      [ids]
    )
    return rows.map(({ id }) => id)
  }

  async listAndCountQueued(
    filters: EventBusTypes.FilterableQueuedEventProps,
    config: { skip?: number; take?: number }
  ): Promise<[EventBusTypes.QueuedEventDTO[], number]> {
    const params = [
      toList(filters.name),
      toList(filters.state),
      toList(filters.ordering_key),
    ]
    const [{ rows }, { rows: counts }] = await Promise.all([
      this.options.client.query<QueuedRow>(LIST_QUEUED, [
        ...params,
        ...pageParams(config),
      ]),
      this.options.client.query<{ count: number }>(COUNT_QUEUED, params),
    ])
    return [
      rows.map((row) => ({
        id: row.id,
        name: row.event_name,
        state: row.state,
        attempts: row.attempts,
        max_attempts: row.max_attempts,
        ordering_key: row.ordering_key,
        created_at: new Date(row.created_at),
        due_at: DUE_STATES.includes(row.state)
          ? new Date(row.available_at)
          : null,
      })),
      counts[0].count,
    ]
  }

  async summarizeQueue(): Promise<EventBusTypes.EventQueueSummaryDTO> {
    const { rows } =
      await this.options.client.query<QueueSummaryRow>(QUEUE_SUMMARY)
    const summary: EventBusTypes.EventQueueSummaryDTO = {
      states: {
        delivering: 0,
        queued: 0,
        retrying: 0,
        scheduled: 0,
        blocked: 0,
        held: 0,
      },
      oldest_queued_ms: null,
      failed: 0,
    }
    for (const { state, count, oldest_ms } of rows) {
      if (state === "failed") {
        summary.failed = count
        continue
      }
      summary.states[state] = count
      if (state === "queued" && oldest_ms !== null) {
        summary.oldest_queued_ms = Math.max(0, Math.round(oldest_ms))
      }
    }
    return summary
  }

  /**
   * The events that match and had failed when it started, in batches: one that
   * is retried and fails again meanwhile isn't returned twice.
   */
  async *#retryCandidates(filters: EventBusTypes.FilterableFailedEventProps) {
    const { rows: clock } = await this.options.client.query<{ now: string }>(
      NOW
    )
    const params = failedParams(filters)
    // A filter that ends later than now would let such an event through.
    const upTo = params[FAILED_UP_TO] as string | null
    if (!upTo || new Date(upTo) > new Date(clock[0].now)) {
      params[FAILED_UP_TO] = clock[0].now
    }
    let after: string | null = null
    while (true) {
      const { rows }: { rows: RetryCandidateRow[] } =
        await this.options.client.query<RetryCandidateRow>(RETRY_CANDIDATES, [
          ...params,
          after,
          RETRY_BATCH_SIZE,
        ])
      if (!rows.length) {
        return
      }
      yield rows
      if (rows.length < RETRY_BATCH_SIZE) {
        return
      }
      after = rows[rows.length - 1].id
    }
  }

  #toFailedEvent(row: FailedRow): EventBusTypes.FailedEventDTO {
    const failedAt = new Date(row.available_at)
    const candidate = {
      ...row,
      failed_subscriber_ids: row.subscriber_errors.map(
        ({ subscriber_id }) => subscriber_id
      ),
    }
    return {
      id: row.id,
      name: row.event_name,
      attempts: row.attempts,
      max_attempts: row.max_attempts,
      ordering_key: row.ordering_key,
      completed_subscriber_ids: row.completed_subscriber_ids,
      errors: row.subscriber_errors,
      last_error: row.last_error,
      missing_subscriber_ids: this.#missingSubscribers(candidate),
      can_retry: this.#canRetry(candidate),
      created_at: new Date(row.created_at),
      failed_at: failedAt,
      expires_at: new Date(
        failedAt.getTime() + this.options.retentionDays * DAY_MS
      ),
    }
  }

  #missingSubscribers({
    event_name,
    failed_subscriber_ids,
  }: Omit<RetryCandidateRow, "id">) {
    const registered = new Set(
      this.options.subscribersOf(event_name).map(({ id }) => id)
    )
    return failed_subscriber_ids.filter(
      (id): id is string => id !== null && !registered.has(id)
    )
  }

  /**
   * A retry deletes the event once the subscribers left have run, so there
   * must be one, and not all of those that failed may be gone. One that failed
   * without an id may be registered on worker instances only, as the Index
   * Module's are, so this instance can't tell that it's gone.
   */
  #canRetry(row: Omit<RetryCandidateRow, "id">) {
    if (row.failed_subscriber_ids.includes(null)) {
      return true
    }
    const completed = new Set(row.completed_subscriber_ids)
    const hasSubscriberLeft = this.options
      .subscribersOf(row.event_name)
      .some(({ id }) => !completed.has(id))
    const failed = row.failed_subscriber_ids.length
    return (
      hasSubscriberLeft &&
      (!failed || this.#missingSubscribers(row).length < failed)
    )
  }
}

const FAILED_UP_TO = 6

/**
 * The parameters of `FAILED_FILTERS`.
 */
function failedParams(
  filters: EventBusTypes.FilterableFailedEventProps
): unknown[] {
  const { $gt, $gte, $lt, $lte } = filters.failed_at ?? {}
  return [
    toList(filters.id),
    toList(filters.name),
    toList(filters.subscriber_id),
    $gt ?? null,
    $gte ?? null,
    $lt ?? null,
    $lte ?? null,
  ]
}

function toList<T>(value: T | T[] | undefined): T[] | null {
  return value === undefined ? null : Array.isArray(value) ? value : [value]
}

function pageParams({ skip, take }: { skip?: number; take?: number }) {
  return [
    Math.min(Math.max(0, Math.trunc(take ?? DEFAULT_PAGE)), MAX_PAGE),
    Math.max(0, Math.trunc(skip ?? 0)),
  ]
}
