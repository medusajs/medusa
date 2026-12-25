import type { EventBusTypes, Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import {
  COUNT_DELIVERED,
  COUNT_FAILED,
  COUNT_FAILED_BY_SUBSCRIBER,
  COUNT_QUEUED,
  DISCARD_FAILED,
  FinishedRow,
  GET_DELIVERED,
  GET_FAILED,
  LIST_QUEUED,
  listDeliveredSql,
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
const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const DUE_STATES: EventBusTypes.QueuedEventState[] = [
  "ready",
  "retrying",
  "scheduled",
]

type StoredEventsOptions = {
  client: SqlClient
  logger: Logger
  retentionDays: number
  /**
   * How many minutes delivered events are kept.
   */
  deliveredRetentionMinutes: number
  /**
   * Whether this instance delivers events, so that it registers every
   * subscriber. A server may lack those registered on workers only.
   */
  delivers: boolean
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
    const [rows, count] = await this.#listAndCount(
      listFailedSql(config.order === "ASC" ? "ASC" : "DESC"),
      COUNT_FAILED,
      failedParams(filters),
      config
    )
    return [rows.map((row) => this.#toFailedEvent(row)), count]
  }

  async listAndCountDelivered(
    filters: EventBusTypes.FilterableDeliveredEventProps,
    config: { skip?: number; take?: number; order?: "ASC" | "DESC" }
  ): Promise<[EventBusTypes.DeliveredEventDTO[], number]> {
    const [rows, count] = await this.#listAndCount(
      listDeliveredSql(config.order === "ASC" ? "ASC" : "DESC"),
      COUNT_DELIVERED,
      [
        ...finishedParams(filters, filters.delivered_at),
        this.options.deliveredRetentionMinutes,
      ],
      config
    )
    return [rows.map((row) => this.#toDeliveredEvent(row)), count]
  }

  async #listAndCount(
    list: string,
    count: string,
    params: unknown[],
    config: { skip?: number; take?: number }
  ): Promise<[FinishedRow[], number]> {
    const [{ rows }, { rows: counts }] = await Promise.all([
      this.options.client.query<FinishedRow>(list, [
        ...params,
        ...pageParams(config),
      ]),
      this.options.client.query<{ count: number }>(count, params),
    ])
    return [rows, counts[0].count]
  }

  async retrieveFailed(
    id: string
  ): Promise<EventBusTypes.FailedEventWithPayloadDTO> {
    const row = await this.#retrieve(GET_FAILED, [id])
    if (!row) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Failed event with id: ${id} was not found`
      )
    }
    return {
      ...this.#toFailedEvent(row),
      data: row.data,
      metadata: row.metadata,
    }
  }

  async retrieveDelivered(
    id: string
  ): Promise<EventBusTypes.DeliveredEventWithPayloadDTO> {
    const row = await this.#retrieve(GET_DELIVERED, [
      id,
      this.options.deliveredRetentionMinutes,
    ])
    if (!row) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Delivered event with id: ${id} was not found`
      )
    }
    return {
      ...this.#toDeliveredEvent(row),
      data: row.data,
      metadata: row.metadata,
    }
  }

  async #retrieve(statement: string, params: unknown[]) {
    const { rows } = await this.options.client.query<
      FinishedRow & { data: unknown; metadata: Record<string, unknown> | null }
    >(statement, params)
    return rows[0]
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
    let unverifiedCount = 0
    const missing = new Set<string>()
    const dropped = new Set<string>()
    for await (const batch of this.#retryCandidates(filters)) {
      for (const row of batch) {
        count++
        const { canRetry, missing: ids, unnamedMissing } = this.#assess(row)
        if (canRetry) {
          retryableCount++
          unverifiedCount += Number(unnamedMissing)
        }
        for (const id of ids) {
          ;(canRetry ? dropped : missing).add(id)
        }
      }
    }
    return {
      count,
      retryable_count: retryableCount,
      missing_subscriber_ids: [...missing].sort(),
      dropped_subscriber_ids: [...dropped].sort(),
      unverified_count: unverifiedCount,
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
      const ids = batch
        .filter((row) => this.#assess(row).canRetry)
        .map(({ id }) => id)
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
    return {
      retried_count: retriedCount,
      skipped_count: count - retriedCount,
      error: failure ? describeFailure(failure) : null,
    }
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
        ready: 0,
        retrying: 0,
        scheduled: 0,
        blocked: 0,
        held: 0,
      },
      oldest_ready_ms: null,
      failed: 0,
      failed_event_names: [],
      delivered_retention_minutes:
        this.options.deliveredRetentionMinutes || null,
    }
    for (const { state, count, oldest_ms, event_name } of rows) {
      if (state === "failed") {
        summary.failed += count
        summary.failed_event_names.push(event_name!)
        continue
      }
      summary.states[state] = count
      if (state === "ready" && oldest_ms !== null) {
        summary.oldest_ready_ms = Math.max(0, Math.round(oldest_ms))
      }
    }
    summary.failed_event_names.sort()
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

  #toDeliveredEvent(row: FinishedRow): EventBusTypes.DeliveredEventDTO {
    const deliveredAt = new Date(row.available_at)
    return {
      id: row.id,
      name: row.event_name,
      failed_attempts: row.attempts,
      max_attempts: row.max_attempts,
      ordering_key: row.ordering_key,
      completed_subscriber_ids: row.completed_subscriber_ids,
      errors: row.subscriber_errors,
      created_at: new Date(row.created_at),
      delivered_at: deliveredAt,
      expires_at: new Date(
        deliveredAt.getTime() +
          this.options.deliveredRetentionMinutes * MINUTE_MS
      ),
    }
  }

  #toFailedEvent(row: FinishedRow): EventBusTypes.FailedEventDTO {
    const failedAt = new Date(row.available_at)
    const errors = row.subscriber_errors.length
      ? row.subscriber_errors
      : this.#legacyErrors(row.event_name, row.last_error)
    const { canRetry, missing } = this.#assess({
      ...row,
      failed_subscriber_ids: errors.map(({ subscriber_id }) => subscriber_id),
      legacy_error: null,
    })
    return {
      id: row.id,
      name: row.event_name,
      attempts: row.attempts,
      max_attempts: row.max_attempts,
      ordering_key: row.ordering_key,
      completed_subscriber_ids: row.completed_subscriber_ids,
      errors,
      last_error: row.last_error,
      missing_subscriber_ids: missing,
      can_retry: canRetry,
      created_at: new Date(row.created_at),
      failed_at: failedAt,
      expires_at: new Date(
        failedAt.getTime() + this.options.retentionDays * DAY_MS
      ),
    }
  }

  /**
   * The errors that `last_error` joins, for an event that failed on a version
   * that didn't store them apart. A message can span lines, so after the first
   * subscriber only those still registered are told from it.
   */
  #legacyErrors(
    eventName: string,
    lastError: string | null
  ): EventBusTypes.EventSubscriberErrorDTO[] {
    const registered = new Set(
      this.options.subscribersOf(eventName).map(({ id }) => id)
    )
    const errors: EventBusTypes.EventSubscriberErrorDTO[] = []
    for (const line of (lastError ?? "").split("\n")) {
      const id = /^(\S+): /.exec(line)?.[1]
      const generated = !!id && GENERATED_ID.test(id)
      if (id && (!errors.length || generated || registered.has(id))) {
        errors.push({
          subscriber_id: generated ? null : id,
          message: line.slice(id.length + 2),
          stack: null,
        })
      } else if (errors.length) {
        errors[errors.length - 1].message += `\n${line}`
      } else {
        // Not a subscriber's error, such as an expired lease.
        return []
      }
    }
    return errors
  }

  /**
   * Whether a failed event can be retried. A retry deletes the event once the
   * subscribers left have run, so there must be one, and not all of those that
   * failed may be gone. A server can't tell whether one that failed without an
   * id is gone: it may be registered on workers only, as the Index Module's
   * are.
   */
  #assess({
    event_name,
    completed_subscriber_ids,
    failed_subscriber_ids,
    legacy_error,
  }: Omit<RetryCandidateRow, "id">) {
    const failed = legacy_error
      ? this.#legacyErrors(event_name, legacy_error).map(
          ({ subscriber_id }) => subscriber_id
        )
      : failed_subscriber_ids
    const registered = this.options.subscribersOf(event_name)
    const ids = new Set(registered.map(({ id }) => id))
    const completed = new Set(completed_subscriber_ids)

    const missing = failed.filter(
      (id): id is string => id !== null && !ids.has(id)
    )
    const unnamed = failed.filter((id) => id === null).length
    const unnamedMissing =
      unnamed > 0 && !registered.some(({ generatedId }) => generatedId)
    const gone = missing.length + (unnamedMissing ? unnamed : 0)

    return {
      missing,
      unnamedMissing,
      canRetry:
        (unnamedMissing && !this.options.delivers) ||
        (registered.some(({ id }) => !completed.has(id)) &&
          (!failed.length || gone < failed.length)),
    }
  }
}

// The ULID that ends the id of a subscriber registered without one.
const GENERATED_ID = /-[0-9A-HJKMNP-TV-Z]{26}$/

/**
 * Why events weren't retried, for people. Other errors, such as the
 * database's, are only logged.
 */
function describeFailure(error: unknown) {
  return MedusaError.isMedusaError(error)
    ? error.message
    : "An unexpected error occurred. The server's logs have the details."
}

const FAILED_UP_TO = 6

function failedParams(filters: EventBusTypes.FilterableFailedEventProps) {
  return finishedParams(filters, filters.failed_at)
}

/**
 * The parameters of `finishedFilters`.
 */
function finishedParams(
  filters: Pick<
    EventBusTypes.FilterableFailedEventProps,
    "id" | "name" | "subscriber_id"
  >,
  { $gt, $gte, $lt, $lte }: EventBusTypes.FinishedEventDateRange = {}
): unknown[] {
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
