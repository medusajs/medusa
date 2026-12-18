import type {
  ConfigModule,
  InternalModuleDeclaration,
  Logger,
  Message,
} from "@medusajs/framework/types"
import {
  AbstractEventBusModuleService,
  isPresent,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import {
  fromKnex,
  SqlClient,
} from "@medusajs/framework/utils/distributed-dispatcher"
import { randomUUID } from "node:crypto"
import { monotonicFactory } from "ulid"
import {
  EventBusDeadLetter,
  EventBusPostgresEmitOptions,
  EventBusPostgresModuleOptions,
  IPostgresEventBusService,
  ListDeadLettersOptions,
} from "../types"
import {
  DeliveryOptions,
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../utils/delivery-options"
import { Dispatcher } from "./dispatcher"
import {
  CLEAR_GROUP,
  DeadLetterRow,
  GroupedRow,
  INSERT_MESSAGES,
  LIST_DEAD,
  MessageRow,
  RELEASE_GROUP,
  RETRY_DEAD,
  SELECT_GROUP,
} from "./sql"

type ApplicationKnex = Parameters<typeof fromKnex>[0]

type InjectedDependencies = {
  logger: Logger
  eventBusPostgresConnection: ApplicationKnex
  eventBusPostgresConfig?: ConfigModule
}

const DEFAULT_CONCURRENCY = 10
const DEFAULT_POLL_INTERVAL_MS = 1000
const DEFAULT_SUBSCRIBER_TIMEOUT_MS = 60_000
// How long shutdown waits for deliveries in progress. Rows it leaves are
// delivered again once their lease expires.
const SHUTDOWN_GRACE_MS = 10_000
const DEFAULT_DEAD_LETTER_PAGE = 50
const MAX_DEAD_LETTER_PAGE = 500
const DEFAULT_DEAD_LETTER_RETENTION_DAYS = 30
// knex's default when neither the config nor the pool sets one.
const DEFAULT_ACQUIRE_TIMEOUT_MS = 60_000
// A group never released or cleared is purged after this long, or after
// `groupedEventsTTL` when that is longer. Redis's 10-minute default would drop
// the groups of long-running workflows.
const MIN_GROUP_RETENTION_MS = 24 * 60 * 60 * 1000
const UNIQUE_VIOLATION = "23505"
// Monotonic, so the ids of one process sort in emit order, which grouped
// events are released in and equal priorities are claimed in.
const nextId = monotonicFactory()

/**
 * Stores emitted events in Postgres, one row per event, and delivers them from
 * worker and shared instances, at least once.
 */
export default class PostgresEventBusService
  extends AbstractEventBusModuleService
  implements IPostgresEventBusService
{
  protected readonly logger_: Logger
  protected readonly supportsInProcessSubscribers = true

  readonly #client: SqlClient
  readonly #knex: ApplicationKnex
  readonly #config: ConfigModule | undefined
  readonly #options: EventBusPostgresModuleOptions
  readonly #warnedOptions = new Set<string>()
  #dispatcher: Dispatcher | undefined
  #pool: ReturnType<typeof ModulesSdkUtils.acquireDispatcherPool> | undefined

  constructor(
    {
      logger,
      eventBusPostgresConnection,
      eventBusPostgresConfig,
    }: InjectedDependencies,
    moduleOptions: EventBusPostgresModuleOptions = {},
    moduleDeclaration: InternalModuleDeclaration
  ) {
    // @ts-ignore
    super(...arguments)

    this.logger_ = logger
    this.#knex = eventBusPostgresConnection
    this.#client = fromKnex(eventBusPostgresConnection)
    this.#config = eventBusPostgresConfig
    this.#options = moduleOptions ?? {}
  }

  __hooks = {
    onApplicationStart: async () => {
      this.startDispatcher()
    },
    onApplicationPrepareShutdown: async () => {
      await this.stopDispatcher()
    },
    onApplicationShutdown: async () => {
      await this.stopDispatcher()
    },
  }

  /**
   * Starts delivering events on this instance, unless it runs in `server`
   * mode or already delivers.
   */
  protected startDispatcher() {
    if (!this.isWorkerMode || this.#dispatcher) {
      return
    }

    this.#pool = ModulesSdkUtils.acquireDispatcherPool(this.#config, this.#knex)
    const knex = this.#pool.value ?? this.#knex

    this.#dispatcher = new Dispatcher({
      client: fromKnex(knex),
      owner: `evbus_${randomUUID()}`,
      logger: this.logger_,
      concurrency: this.#options.concurrency ?? DEFAULT_CONCURRENCY,
      pollIntervalMs: this.#options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      subscriberTimeoutMs:
        this.#options.subscriberTimeoutMs ?? DEFAULT_SUBSCRIBER_TIMEOUT_MS,
      acquireTimeoutMs: acquireTimeoutMs(knex),
      deadLetterRetentionDays: retentionDays(
        this.#options.deadLetterRetentionDays
      ),
      subscribersOf: (eventName) => [
        ...(this.eventToSubscribersMap.get(eventName) ?? []),
        ...(this.eventToSubscribersMap.get("*") ?? []),
      ],
      toEvent: (row: MessageRow) => ({
        name: row.event_name,
        data: row.data,
        metadata: this.parseEventMetadataDates(row.metadata ?? undefined),
      }),
    })
    this.#dispatcher.start()
  }

  protected async stopDispatcher() {
    const dispatcher = this.#dispatcher
    const pool = this.#pool
    this.#dispatcher = undefined
    this.#pool = undefined
    await dispatcher?.stop(SHUTDOWN_GRACE_MS)
    await pool?.release()
  }

  async emit<T = unknown>(
    eventsData: Message<T> | Message<T>[],
    options: EventBusPostgresEmitOptions = {}
  ): Promise<void> {
    const messages = (
      Array.isArray(eventsData) ? eventsData : [eventsData]
    ).map((message) => ({
      ...message,
      metadata: this.withCreatedAtMetadata(message.metadata),
    }))
    if (!messages.length) {
      return
    }

    this.warnUnsupportedOptions(options)
    messages.forEach((message) => this.warnUnsupportedOptions(message.options))

    const toEmit = messages.filter(
      (message) => !isPresent(message.metadata?.eventGroupId)
    )
    const toGroup = messages.filter((message) =>
      isPresent(message.metadata?.eventGroupId)
    )

    toEmit.forEach((message) =>
      this.callInterceptors(message, { isGrouped: false })
    )
    const published = toEmit.map((message) => ({
      ...message,
      metadata: this.withPublishedAtMetadata(message.metadata),
    }))
    this.runInProcessSubscribers(
      published.map(({ options: _options, ...message }) => message)
    )

    const groupExpiresInMs = Math.max(
      MIN_GROUP_RETENTION_MS,
      (Number(options.groupedEventsTTL) || 0) * 1000
    )
    const rows = [
      ...published
        .filter((message) => this.hasQueuedSubscriber(message.name))
        .map((message) => {
          const delivery = this.resolveDelivery(message, options)
          return this.toRow(message, delivery, {
            status: "pending",
            waitMs: delivery.delayMs,
          })
        }),
      // Grouped events are filtered by subscriber when their group is
      // released, as in the Redis provider.
      ...toGroup.map((message) => {
        const delivery = this.resolveDelivery(message, options)
        if (delivery.delayMs > 0) {
          this.warnOnce(
            "grouped:delay",
            `The Postgres event bus ignores "delay" for grouped events.`
          )
        }
        return this.toRow(message, delivery, {
          status: "grouped",
          eventGroupId: message.metadata!.eventGroupId!,
          waitMs: groupExpiresInMs,
        })
      }),
    ]

    if (!rows.length) {
      return
    }

    await this.#client.query(INSERT_MESSAGES, [JSON.stringify(rows)])
    if (published.length) {
      this.#dispatcher?.wake()
    }
  }

  /**
   * Makes the group's events deliverable: interceptors and in-process subscribers
   * run now, and events without a queued subscriber, or whose dedup id is
   * already pending, are dropped.
   */
  async releaseGroupedEvents(eventGroupId: string): Promise<void> {
    if (!eventGroupId) {
      return
    }

    const { rows } = await this.#client.query<GroupedRow>(SELECT_GROUP, [
      eventGroupId,
    ])
    if (!rows.length) {
      return
    }

    const events = rows.map((row) => ({
      row,
      event: {
        name: row.event_name,
        data: row.data,
        metadata: this.parseEventMetadataDates(row.metadata ?? undefined),
      },
    }))
    events.forEach(({ event }) =>
      this.callInterceptors(event, { isGrouped: true, eventGroupId })
    )
    const published = events.map(({ row, event }) => ({
      row,
      event: {
        ...event,
        metadata: this.withPublishedAtMetadata(event.metadata),
      },
    }))
    this.runInProcessSubscribers(published.map(({ event }) => event))

    const dedupIds = new Set<string>()
    const toRelease = published.filter(({ row }) => {
      if (!this.hasQueuedSubscriber(row.event_name)) {
        return false
      }
      if (row.dedup_id) {
        if (dedupIds.has(row.dedup_id)) {
          return false
        }
        dedupIds.add(row.dedup_id)
      }
      return true
    })

    const params = [
      JSON.stringify(
        toRelease.map(({ row, event }) => ({
          id: row.id,
          metadata: event.metadata,
        }))
      ),
      rows.map((row) => row.id),
    ]
    let released: number
    try {
      released = await this.#releaseGroup(params)
    } catch (error) {
      // An emit can make a dedup id pending between the check and the
      // update; the retry then drops that row.
      if ((error as { code?: string })?.code !== UNIQUE_VIOLATION) {
        throw error
      }
      released = await this.#releaseGroup(params)
    }
    if (released) {
      this.#dispatcher?.wake()
    }
  }

  /**
   * Removes the group's events that were not released, or only those with the
   * given names.
   */
  async clearGroupedEvents(
    eventGroupId: string,
    { eventNames }: { eventNames?: string[] } = {}
  ): Promise<void> {
    if (!eventGroupId) {
      return
    }
    await this.#client.query(CLEAR_GROUP, [
      eventGroupId,
      eventNames?.length ? eventNames : null,
    ])
  }

  async listDeadLetters(
    options: ListDeadLettersOptions = {}
  ): Promise<EventBusDeadLetter[]> {
    const limit = Math.min(
      Math.max(1, Math.trunc(options.limit ?? DEFAULT_DEAD_LETTER_PAGE)),
      MAX_DEAD_LETTER_PAGE
    )
    const offset = Math.max(0, Math.trunc(options.offset ?? 0))
    const { rows } = await this.#client.query<DeadLetterRow>(LIST_DEAD, [
      options.eventName ?? null,
      limit,
      offset,
    ])
    return rows.map((row) => ({
      id: row.id,
      name: row.event_name,
      data: row.data,
      metadata: this.parseEventMetadataDates(row.metadata ?? undefined) ?? null,
      attempts: row.attempts,
      completed_subscriber_ids: row.completed_subscriber_ids,
      last_error: row.last_error,
      failed_at: new Date(row.available_at),
    }))
  }

  async retryDeadLetters(ids: string[]): Promise<string[]> {
    if (!ids.length) {
      return []
    }
    const { rows } = await this.#client.query<{ id: string }>(RETRY_DEAD, [ids])
    if (rows.length) {
      this.#dispatcher?.wake()
    }
    return rows.map((row) => row.id)
  }

  async #releaseGroup(params: unknown[]): Promise<number> {
    const { rows } = await this.#client.query<{ released: number }>(
      RELEASE_GROUP,
      params
    )
    return rows[0]?.released ?? 0
  }

  private hasQueuedSubscriber(eventName: string) {
    // In-process subscribers are not in this map, so an event only they
    // subscribe to is not stored.
    return (
      !!this.eventToSubscribersMap.get(eventName)?.length ||
      !!this.eventToSubscribersMap.get("*")?.length
    )
  }

  private resolveDelivery(
    message: Message<unknown>,
    options: EventBusPostgresEmitOptions
  ): DeliveryOptions {
    const delivery = resolveDeliveryOptions(
      this.#options.jobOptions,
      options,
      message.options as EventBusPostgresEmitOptions | undefined
    )
    for (const key of delivery.invalid) {
      this.logger_.warn(
        `The Postgres event bus ignores the invalid "${key}" of ${message.name}, and uses the default instead.`
      )
    }
    return delivery
  }

  private toRow(
    message: Message<unknown>,
    delivery: DeliveryOptions,
    {
      status,
      eventGroupId,
      waitMs,
    }: { status: "pending" | "grouped"; eventGroupId?: string; waitMs: number }
  ) {
    return {
      id: `evbus_${nextId()}`,
      event_name: message.name,
      data: message.data ?? null,
      metadata: message.metadata ?? null,
      max_attempts: delivery.maxAttempts,
      backoff: delivery.backoff,
      priority: delivery.priority,
      dedup_id: delivery.dedupId,
      event_group_id: eventGroupId ?? null,
      status,
      wait_ms: waitMs,
    }
  }

  private warnUnsupportedOptions(options: Record<string, unknown> | undefined) {
    for (const key of unsupportedOptions(options)) {
      this.warnOnce(
        key,
        `The Postgres event bus ignores the emit option "${key}".`
      )
    }
  }

  private warnOnce(key: string, message: string) {
    if (this.#warnedOptions.has(key)) {
      return
    }
    this.#warnedOptions.add(key)
    this.logger_.warn(message)
  }
}

/**
 * The acquire timeout knex applies: the smaller of the config's and the
 * pool's.
 */
function acquireTimeoutMs(knex: ApplicationKnex): number {
  const config = (
    knex as {
      client?: {
        config?: {
          acquireConnectionTimeout?: number
          pool?: { acquireTimeoutMillis?: number }
        }
      }
    }
  ).client?.config
  const timeouts = [
    config?.acquireConnectionTimeout,
    config?.pool?.acquireTimeoutMillis,
  ].filter((timeout): timeout is number => typeof timeout === "number")
  return timeouts.length ? Math.min(...timeouts) : DEFAULT_ACQUIRE_TIMEOUT_MS
}

function retentionDays(days: number | undefined) {
  return Number.isInteger(days) && days! >= 1
    ? days!
    : DEFAULT_DEAD_LETTER_RETENTION_DAYS
}
