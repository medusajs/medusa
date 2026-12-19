import type {
  ConfigModule,
  InternalModuleDeclaration,
  Logger,
  Message,
} from "@medusajs/framework/types"
import {
  AbstractEventBusModuleService,
  isPresent,
  MedusaError,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import {
  acquireRedisNotifier,
  Notifier,
  SharedHandle,
  WakeMessage,
  acquireDispatcherPool,
  ApplicationKnex,
  fromKnex,
  databaseChannel,
  SqlClient,
} from "@medusajs/framework/utils/distributed-dispatcher"
import { createHash, randomUUID } from "node:crypto"
import { monotonicFactory } from "ulid"
import {
  EventBusDeadLetter,
  EventBusPostgresEmitOptions,
  EventBusPostgresModuleOptions,
  ImportedEventBusMessage,
  ListDeadLettersOptions,
} from "../types"
import {
  DeliveryOptions,
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../utils/delivery-options"
import { Dispatcher } from "./dispatcher"
import { Transaction, withOrderingKeys } from "./ordering"
import {
  CLEAR_GROUP,
  DEAD_ORDERING_KEYS,
  DeadLetterRow,
  GroupedRow,
  IMPORT_MESSAGES,
  INSERT_MESSAGES,
  LIST_DEAD,
  MessageRow,
  RELEASE_GROUP,
  RETRY_DEAD,
  SELECT_GROUP,
} from "./sql"

/**
 * A knex instance, which can run a transaction.
 */
type TransactionalKnex = ApplicationKnex & {
  transaction<T>(run: (trx: ApplicationKnex) => Promise<T>): Promise<T>
}

type InjectedDependencies = {
  logger: Logger
  /**
   * The connection events are stored with: the application's, or the
   * module's own in separate-database mode.
   */
  eventBusPostgresConnection: TransactionalKnex
  /**
   * The database the dispatcher pool is opened on, as a project config.
   */
  eventBusPostgresConfig?: ConfigModule
  /**
   * The application's config, which names the notifier channel. Defaults to
   * `eventBusPostgresConfig`.
   */
  eventBusPostgresAppConfig?: ConfigModule
  /**
   * Whether `eventBusPostgresConnection` was opened for this module, and so
   * is closed with it.
   */
  eventBusPostgresOwnsConnection?: boolean
}

const transactionOn =
  (knex: TransactionalKnex): Transaction =>
  (run) =>
    knex.transaction((trx) => run(fromKnex(trx)))

const DEFAULT_CONCURRENCY = 10
const DEFAULT_POLL_INTERVAL_MS = 1000
// Below this, polls keep a database that suspends when unused (Neon) awake.
const MIN_IDLE_POLL_INTERVAL_MS = 5 * 60 * 1000
// The workflow engine's channel prefix: the event bus wakes a target of its
// own on the engine's channel, so the two share one Redis notifier.
const NOTIFIER_CHANNEL_PREFIX = "workflow_engine"
const WAKE_TARGET = "event_bus"
// How long a won wake keeps other workers from acting on the same wake.
const WAKE_LOCK_MS = 100
const DEFAULT_SUBSCRIBER_TIMEOUT_MS = 60_000
// How long shutdown waits for deliveries in progress. Rows it leaves are
// delivered again once their lease expires.
const SHUTDOWN_GRACE_MS = 10_000
const DEFAULT_DEAD_LETTER_PAGE = 50
// A group never released or cleared is purged after this long, or after
// `groupedEventsTTL` when that is longer. Redis's 10-minute default would drop
// the groups of long-running workflows.
const MIN_GROUP_RETENTION_MS = 24 * 60 * 60 * 1000
const UNIQUE_VIOLATION = "23505"
// Monotonic, so the ids of one process sort in emit order, which grouped
// events are released in and equal priorities are claimed in.
const nextId = monotonicFactory()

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
  readonly #transaction: Transaction
  readonly #knex: TransactionalKnex
  readonly #config: ConfigModule | undefined
  readonly #appConfig: ConfigModule | undefined
  readonly #ownsConnection: boolean
  readonly #options: EventBusPostgresModuleOptions
  readonly #warnedOptions = new Set<string>()
  readonly #owner = `evbus_${randomUUID()}`
  #dispatcher: Dispatcher | undefined
  #pool: SharedHandle<TransactionalKnex | undefined> | undefined
  #notifier: SharedHandle<Notifier> | undefined
  #unsubscribe: Promise<(() => Promise<void> | void) | undefined> | undefined

  constructor(
    {
      logger,
      eventBusPostgresConnection,
      eventBusPostgresConfig,
      eventBusPostgresAppConfig,
      eventBusPostgresOwnsConnection,
    }: InjectedDependencies,
    moduleOptions: EventBusPostgresModuleOptions = {},
    moduleDeclaration: InternalModuleDeclaration
  ) {
    // @ts-ignore
    super(...arguments)

    this.logger_ = logger
    this.#knex = eventBusPostgresConnection
    this.#options = moduleOptions ?? {}
    this.#config = eventBusPostgresConfig
    this.#appConfig = eventBusPostgresAppConfig ?? eventBusPostgresConfig
    this.#ownsConnection = !!eventBusPostgresOwnsConnection

    // An emit uses the database, so idle-mode maintenance can run with it.
    const client = fromKnex(eventBusPostgresConnection)
    this.#client = {
      query: (sql, params) => {
        this.#dispatcher?.activity()
        return client.query(sql, params)
      },
    }
    const transaction = transactionOn(eventBusPostgresConnection)
    this.#transaction = (run) => {
      this.#dispatcher?.activity()
      return transaction(run)
    }

    const notifier = this.#options.notifier
    if (notifier && (notifier.type !== "redis" || !notifier.url)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        'The notifier of the Postgres event bus must be { type: "redis", url: "..." }.'
      )
    }
    const idlePollIntervalMs = this.#options.idlePollIntervalMs
    if (
      idlePollIntervalMs !== undefined &&
      idlePollIntervalMs < MIN_IDLE_POLL_INTERVAL_MS
    ) {
      this.logger_.warn(
        `The Postgres event bus polls every ${idlePollIntervalMs}ms while idle (idlePollIntervalMs), which keeps a database that suspends after 5 minutes unused awake.`
      )
    }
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
      if (this.#ownsConnection) {
        await this.#knex.destroy?.()
      }
    },
  }

  /**
   * Starts delivering events on this instance, unless it runs in `server`
   * mode or already delivers.
   */
  protected startDispatcher() {
    this.#startNotifier()
    if (!this.isWorkerMode || this.#dispatcher) {
      return
    }

    // Shared with the workflow engine's dispatchers on the same database.
    this.#pool = acquireDispatcherPool(
      poolDriver,
      this.#config,
      this.#knex
    ) as SharedHandle<TransactionalKnex | undefined>

    const knex = this.#pool.value ?? this.#knex
    this.#dispatcher = new Dispatcher({
      client: fromKnex(knex),
      transaction: transactionOn(knex),
      owner: this.#owner,
      logger: this.logger_,
      concurrency: this.#options.concurrency ?? DEFAULT_CONCURRENCY,
      pollIntervalMs: this.#options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      idlePollIntervalMs: this.#options.idlePollIntervalMs,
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
    this.#subscribeToWakes()
  }

  protected async stopDispatcher() {
    const dispatcher = this.#dispatcher
    const pool = this.#pool
    const notifier = this.#notifier
    const unsubscribe = this.#unsubscribe
    this.#dispatcher = undefined
    this.#pool = undefined
    this.#notifier = undefined
    this.#unsubscribe = undefined
    await dispatcher?.stop(SHUTDOWN_GRACE_MS)
    await pool?.release()
    await (
      await unsubscribe
    )?.()
    await notifier?.release()
  }

  /**
   * Opens the Redis notifier, shared with the workflow engine's when both use
   * the same URL, on every instance: servers only publish wakes.
   */
  #startNotifier() {
    const url = this.#options.notifier?.url
    if (!url || this.#notifier) {
      return
    }
    const channel = databaseChannel(
      poolDriver,
      NOTIFIER_CHANNEL_PREFIX,
      this.#appConfig,
      this.#appConfig === this.#config ? this.#knex : undefined
    )
    this.#notifier = acquireRedisNotifier({
      url,
      channel,
      // Loaded only when a notifier is configured.
      connect: (redisUrl) => {
        const Redis = require("ioredis")
        return new Redis(redisUrl, { lazyConnect: true })
      },
      onConnectionLost: (error) =>
        this.logger_.warn(
          `Event bus notifier lost Redis, polling until it is back: ${error.message}`
        ),
    })
  }

  /**
   * Subscribes in the background, so an unreachable Redis holds up neither
   * boot nor shutdown. One worker wins each wake.
   */
  #subscribeToWakes() {
    const notifier = this.#notifier?.value
    if (!notifier || this.#unsubscribe) {
      return
    }
    this.#unsubscribe = notifier
      .subscribe(
        (message) => {
          if (message.type !== "wake") {
            return
          }
          if ((message as WakeMessage).origin === this.#owner) {
            return
          }
          void notifier
            .claimWake(this.#owner, WAKE_LOCK_MS, WAKE_TARGET)
            .then((won) => {
              if (won) {
                this.#dispatcher?.wake()
              }
            })
            .catch((error) =>
              this.logger_.warn(
                `Event bus: failed to claim a wake-up: ${(error as Error)?.message ?? error}`
              )
            )
        },
        { target: WAKE_TARGET, events: false }
      )
      .catch((error) => {
        this.logger_.warn(
          `Event bus: failed to subscribe to wake-ups, polling instead: ${(error as Error)?.message ?? error}`
        )
        return undefined
      })
  }

  /**
   * Asks a dispatcher to look for due events: this instance's, or another's
   * through the notifier when this one delivers none.
   */
  #wake() {
    if (this.#dispatcher) {
      this.#dispatcher.wake()
      return
    }
    this.#notifier?.value
      .publish({ type: "wake", origin: this.#owner, target: WAKE_TARGET })
      .catch((error) =>
        this.logger_.warn(
          `Event bus: failed to publish a wake-up: ${(error as Error)?.message ?? error}`
        )
      )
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

    const params = [JSON.stringify(rows.map((row, ord) => ({ ...row, ord })))]
    const keys = [
      ...new Set(
        rows.flatMap((row) =>
          row.status === "pending" && row.ordering_key ? [row.ordering_key] : []
        )
      ),
    ]
    if (keys.length) {
      await withOrderingKeys(this.#transaction, keys, (client) =>
        client.query(INSERT_MESSAGES, params)
      )
    } else {
      await this.#client.query(INSERT_MESSAGES, params)
    }
    if (published.length) {
      this.#wake()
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
        toRelease.map(({ row, event }, ord) => ({
          id: row.id,
          metadata: event.metadata,
          ord,
        }))
      ),
      rows.map((row) => row.id),
    ]
    const keys = [
      ...new Set(
        toRelease.flatMap(({ row }) =>
          row.ordering_key ? [row.ordering_key] : []
        )
      ),
    ]
    let released: number
    try {
      released = await this.#releaseGroup(params, keys)
    } catch (error) {
      // An emit can make a dedup id pending between the check and the
      // update; the retry then drops that row.
      if ((error as { code?: string })?.code !== UNIQUE_VIOLATION) {
        throw error
      }
      released = await this.#releaseGroup(params, keys)
    }
    if (released) {
      this.#wake()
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
    const keys = (
      await this.#client.query<{ key: string }>(DEAD_ORDERING_KEYS, [ids])
    ).rows.map(({ key }) => key)
    const retry = (client: SqlClient) =>
      client.query<{ id: string }>(RETRY_DEAD, [ids])
    const { rows } = keys.length
      ? (await withOrderingKeys(this.#transaction, keys, retry)).result
      : await retry(this.#client)
    if (rows.length) {
      this.#wake()
    }
    return rows.map((row) => row.id)
  }

  /**
   * Stores events queued by another event bus, such as the jobs left in the
   * Redis provider's queue when a project switches providers, with their
   * attempts and completed subscribers. Interceptors and in-process subscribers
   * don't run: they ran when the event was first emitted. An event already
   * imported and still stored is skipped, so importing twice is safe while
   * nothing delivers in between. Returns how many were inserted.
   */
  async importMessages(messages: ImportedEventBusMessage[]): Promise<number> {
    if (!messages.length) {
      return 0
    }
    const rows = messages.map((message) => {
      const {
        delay: _delay,
        orderingKey: _orderingKey,
        ...options
      } = message.options ?? {}
      const delivery = this.resolveDelivery(
        { name: message.name, data: message.data },
        options
      )
      const attempts = Math.max(0, Math.floor(message.attemptsMade ?? 0))
      return {
        id: `evbus_imp_${createHash("sha256")
          .update(message.sourceId)
          .digest("hex")
          .slice(0, 32)}`,
        event_name: message.name,
        data: message.data ?? null,
        metadata: message.metadata ?? null,
        max_attempts: Math.max(delivery.maxAttempts, attempts + 1),
        backoff: delivery.backoff,
        priority: delivery.priority,
        dedup_id: delivery.dedupId,
        attempts,
        completed_subscriber_ids: message.completedSubscriberIds?.length
          ? message.completedSubscriberIds
          : null,
        available_at: message.availableAt?.toISOString() ?? null,
      }
    })
    const { rows: inserted } = await this.#client.query<{ id: string }>(
      IMPORT_MESSAGES,
      [JSON.stringify(rows)]
    )
    if (inserted.length) {
      this.#wake()
    }
    return inserted.length
  }

  async #releaseGroup(params: unknown[], keys: string[]): Promise<number> {
    const release = async (client: SqlClient) => {
      const { rows } = await client.query<{ released: number }>(
        RELEASE_GROUP,
        params
      )
      return rows[0]?.released ?? 0
    }
    if (!keys.length) {
      return await release(this.#client)
    }
    const { result } = await withOrderingKeys(this.#transaction, keys, release)
    return result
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
      ordering_key: delivery.orderingKey,
      status,
      wait_ms: waitMs,
      // A grouped event's delay counts from its group's release.
      delay_ms:
        status === "grouped" && delivery.delayMs > 0 ? delivery.delayMs : null,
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
