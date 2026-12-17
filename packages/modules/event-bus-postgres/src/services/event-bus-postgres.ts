import type {
  ConfigModule,
  InternalModuleDeclaration,
  Logger,
  Message,
} from "@medusajs/framework/types"
import {
  AbstractEventBusModuleService,
  generateEntityId,
  isPresent,
  MedusaError,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import {
  acquireShared,
  SharedHandle,
  ApplicationKnex,
  createDispatcherPool,
  fromKnex,
  databaseChannel,
  SqlClient,
} from "@medusajs/framework/utils/distributed-dispatcher"
import { randomUUID } from "node:crypto"
import {
  EventBusDeadLetter,
  EventBusPostgresEmitOptions,
  EventBusPostgresModuleOptions,
  ListDeadLettersOptions,
} from "../types"
import {
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../utils/delivery-options"
import { Dispatcher } from "./dispatcher"
import {
  DeadLetterRow,
  INSERT_MESSAGES,
  LIST_DEAD,
  MessageRow,
  RETRY_DEAD,
} from "./sql"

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

const poolDriver = {
  createPgConnection: ModulesSdkUtils.createPgConnection,
  stripSslMode: (url: string | undefined) =>
    ModulesSdkUtils.stripSslMode(url) || undefined,
}

/**
 * Stores emitted events in Postgres, one row per event, and delivers them from
 * worker and shared instances, at least once.
 */
export default class PostgresEventBusService extends AbstractEventBusModuleService {
  protected readonly logger_: Logger
  protected readonly supportsInProcessSubscribers = true

  readonly #client: SqlClient
  readonly #knex: ApplicationKnex
  readonly #config: ConfigModule | undefined
  readonly #options: EventBusPostgresModuleOptions
  readonly #warnedOptions = new Set<string>()
  #dispatcher: Dispatcher | undefined
  #pool: SharedHandle<ApplicationKnex | undefined> | undefined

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

    const channel = databaseChannel(
      poolDriver,
      "event_bus",
      this.#config,
      this.#knex
    )
    this.#pool = acquireShared(
      `queue-pool:${channel ?? randomUUID()}`,
      () => createDispatcherPool(poolDriver, this.#config, this.#knex),
      (pool) => pool?.destroy?.()
    )

    this.#dispatcher = new Dispatcher({
      client: fromKnex(this.#pool.value ?? this.#knex),
      owner: `evbus_${randomUUID()}`,
      logger: this.logger_,
      concurrency: this.#options.concurrency ?? DEFAULT_CONCURRENCY,
      pollIntervalMs: this.#options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      subscriberTimeoutMs:
        this.#options.subscriberTimeoutMs ?? DEFAULT_SUBSCRIBER_TIMEOUT_MS,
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

    if (messages.some((message) => isPresent(message.metadata?.eventGroupId))) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The Postgres event bus doesn't support grouped events yet."
      )
    }

    this.warnUnsupportedOptions(options)
    messages.forEach((message) => {
      this.warnUnsupportedOptions(message.options)
      this.callInterceptors(message, { isGrouped: false })
    })

    const published = messages.map((message) => ({
      ...message,
      metadata: this.withPublishedAtMetadata(message.metadata),
    }))

    this.runInProcessSubscribers(
      published.map(({ options: _options, ...message }) => message)
    )

    // In-process subscribers are not in this map, so an event only they
    // subscribe to is not stored.
    const hasWildcard = !!this.eventToSubscribersMap.get("*")?.length
    const rows = published
      .filter(
        (message) =>
          hasWildcard || !!this.eventToSubscribersMap.get(message.name)?.length
      )
      .map((message) => {
        const delivery = resolveDeliveryOptions(
          this.#options.jobOptions,
          options,
          message.options as EventBusPostgresEmitOptions | undefined
        )
        return {
          id: generateEntityId(undefined, "evbus"),
          event_name: message.name,
          data: message.data ?? null,
          metadata: message.metadata ?? null,
          max_attempts: delivery.maxAttempts,
          backoff: delivery.backoff,
        }
      })

    if (!rows.length) {
      return
    }

    await this.#client.query(INSERT_MESSAGES, [JSON.stringify(rows)])
    this.#dispatcher?.wake()
  }

  /**
   * Grouped events are not staged by this provider yet, so there is never a
   * group to release.
   */
  async releaseGroupedEvents(_eventGroupId: string): Promise<void> {}

  /**
   * Grouped events are not staged by this provider yet, so there is never a
   * group to clear.
   */
  async clearGroupedEvents(
    _eventGroupId: string,
    _options?: { eventNames?: string[] }
  ): Promise<void> {}

  /**
   * Lists events whose delivery failed for good, newest first. They are kept
   * for 30 days.
   */
  async listDeadLetters(
    options: ListDeadLettersOptions = {}
  ): Promise<EventBusDeadLetter[]> {
    const { rows } = await this.#client.query<DeadLetterRow>(LIST_DEAD, [
      options.eventName ?? null,
      options.limit ?? DEFAULT_DEAD_LETTER_PAGE,
      options.offset ?? 0,
    ])
    return rows.map((row) => ({
      id: row.id,
      name: row.event_name,
      data: row.data,
      metadata: row.metadata,
      attempts: row.attempts,
      completed_subscriber_ids: row.completed_subscriber_ids ?? [],
      last_error: row.last_error,
      failed_at: new Date(row.available_at),
    }))
  }

  /**
   * Queues dead letters for delivery again, with their attempts reset. Only
   * the subscribers that had not succeeded run. Returns the ids that were
   * dead letters.
   */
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

  private warnUnsupportedOptions(options: Record<string, unknown> | undefined) {
    for (const key of unsupportedOptions(options)) {
      if (this.#warnedOptions.has(key)) {
        continue
      }
      this.#warnedOptions.add(key)
      this.logger_.warn(
        `The Postgres event bus ignores the emit option "${key}".`
      )
    }
  }
}
