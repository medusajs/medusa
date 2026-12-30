import type {
  ConfigModule,
  EventBusTypes,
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
  fromKnex,
  SqlClient,
  systemClock,
  waitAtMost,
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
  MAX_DELAY_MS,
  MAX_ORDERING_KEY_LENGTH,
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../utils/delivery-options"
import { Dispatcher } from "./dispatcher"
import {
  keyBatches,
  MAX_KEYS_PER_TRANSACTION,
  retryLockTimeouts,
  Transaction,
  withOrderingKeys,
} from "./ordering"
import { StoredEvents } from "./stored-events"
import {
  CLEAR_GROUP,
  DEAD_ORDERING_KEYS,
  DeadLetterRow,
  INSERT_MESSAGES,
  LIST_DEAD,
  MessageRow,
  RELEASE_GROUP,
  ReleasedRow,
  RETRY_DEAD,
} from "./sql"

type KnexLike = Parameters<typeof fromKnex>[0]
/**
 * A knex instance. Changes to an ordering key's queue run in a transaction.
 */
type ApplicationKnex = KnexLike & {
  transaction<T>(
    run: (trx: KnexLike) => Promise<T>,
    config?: { isolationLevel?: "read committed" }
  ): Promise<T>
}

const transactionOn =
  (knex: ApplicationKnex): Transaction =>
  (run) =>
    knex.transaction(
      (trx) => run(fromKnex(trx)),
      // Ordering relies on each statement seeing what committed before it,
      // whatever the server's default isolation level.
      { isolationLevel: "read committed" }
    )

type InjectedDependencies = {
  logger: Logger
  /**
   * The connection events are stored with: the application's, or the
   * module's own in separate-database mode.
   */
  eventBusPostgresConnection: ApplicationKnex
  /**
   * The application's config: its database names the notifier channel, and
   * holds the dispatcher pool unless `eventBusPostgresDatabase` is set.
   */
  eventBusPostgresConfig?: ConfigModule
  /**
   * The module's own database, in separate-database mode, when its URL is
   * known. Without it, the dispatcher claims through
   * `eventBusPostgresConnection`.
   */
  eventBusPostgresDatabase?: ModulesSdkUtils.DispatcherDatabase
  /**
   * Whether events are stored in the module's own database.
   */
  eventBusPostgresOwnDatabase?: boolean
}

const DEFAULT_CONCURRENCY = 10
const DEFAULT_POLL_INTERVAL_MS = 1000
// Below this, polls keep a database that suspends when unused (Neon) awake.
const MIN_IDLE_POLL_INTERVAL_MS = 5 * 60 * 1000
const MS_OPTIONS = [
  "pollIntervalMs",
  "idlePollIntervalMs",
  "orderingLockTimeoutMs",
  "orderingHoldTimeoutMs",
] as const
// How long an emit, release or retry waits for its ordering keys' lock while
// holding an application connection.
const DEFAULT_ORDERING_LOCK_TIMEOUT_MS = 5_000
// How often a call that already changed some rows tries to lock the keys of
// the rest, since failing leaves it half done.
const PARTIAL_LOCK_ATTEMPTS = 3
// The workflow engine's channel prefix: the event bus wakes a target of its
// own on the engine's channel, so the two share one Redis notifier.
const NOTIFIER_CHANNEL_PREFIX = "workflow_engine"
const WAKE_TARGET = "event_bus"
// How long a won wake keeps other workers from acting on the same wake.
const WAKE_LOCK_MS = 100
// While Redis is unreachable its driver holds commands back for over a minute.
// Neither a wake nor a shutdown waits for them longer than this.
const REDIS_WAIT_MS = 1_000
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
// `delay_ms` is an integer column: a grouped event's delay is capped at about
// 24 days.
const MAX_GROUPED_DELAY_MS = 2_147_483_647
const UNIQUE_VIOLATION = "23505"
// A group's release takes its unkeyed rows, then its keyed ones under their
// keys' lock. Rows added with new keys meanwhile need another pass; past the
// last, they stay grouped.
const MAX_RELEASE_PASSES = 3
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
  readonly #transaction: Transaction
  readonly #knex: ApplicationKnex
  readonly #config: ConfigModule | undefined
  readonly #database: ModulesSdkUtils.DispatcherDatabase | undefined
  readonly #ownDatabase: boolean
  readonly #options: EventBusPostgresModuleOptions
  readonly #storedEvents: StoredEvents
  readonly #warnedOptions = new Set<string>()
  readonly #owner = `evbus_${randomUUID()}`
  #dispatcher: Dispatcher | undefined
  #pool: ReturnType<typeof ModulesSdkUtils.acquireDispatcherPool> | undefined
  #notifier: SharedHandle<Notifier> | undefined
  #unsubscribe: Promise<(() => Promise<void> | void) | undefined> | undefined
  #stopConnectionWatch: (() => void) | undefined
  // Tests lengthen it.
  protected wakeLockMs_ = WAKE_LOCK_MS

  constructor(
    {
      logger,
      eventBusPostgresConnection,
      eventBusPostgresConfig,
      eventBusPostgresDatabase,
      eventBusPostgresOwnDatabase,
    }: InjectedDependencies,
    moduleOptions: EventBusPostgresModuleOptions = {},
    moduleDeclaration: InternalModuleDeclaration
  ) {
    // @ts-ignore
    super(...arguments)

    this.logger_ = logger
    this.#knex = eventBusPostgresConnection
    this.#options = withoutDefaultOrderingKey(moduleOptions ?? {}, logger)
    this.#config = eventBusPostgresConfig
    this.#database = eventBusPostgresDatabase
    this.#ownDatabase =
      !!eventBusPostgresOwnDatabase || !!eventBusPostgresDatabase

    // An emit uses the database, so idle-mode maintenance can run with it.
    const client = fromKnex(eventBusPostgresConnection)
    this.#client = {
      query: (sql, params) => {
        this.#dispatcher?.activity()
        return client.query(sql, params)
      },
    }
    this.#storedEvents = new StoredEvents({
      client: this.#client,
      logger: this.logger_,
      retentionDays: retentionDays(this.#options.deadLetterRetentionDays),
      deliveredRetentionMinutes: this.#options.deliveredRetentionMinutes ?? 0,
      delivers: moduleDeclaration.worker_mode !== "server",
      subscribersOf: (eventName) => this.#queuedSubscribersOf(eventName),
      retry: (ids) => this.retryDeadLetters(ids),
    })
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
    for (const key of MS_OPTIONS) {
      const value = this.#options[key]
      if (value !== undefined && !(Number.isFinite(value) && value > 0)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `The Postgres event bus option ${key} must be a positive number of milliseconds.`
        )
      }
    }
    const deliveredRetentionMinutes = this.#options.deliveredRetentionMinutes
    if (
      deliveredRetentionMinutes !== undefined &&
      !(
        Number.isFinite(deliveredRetentionMinutes) &&
        deliveredRetentionMinutes >= 0
      )
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The Postgres event bus option deliveredRetentionMinutes must be a number of minutes, or 0 to keep no delivered events."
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
      this.#startNotifier()
      this.startDispatcher()
    },
    onApplicationPrepareShutdown: async () => {
      await this.stopDispatcher()
    },
    // The notifier outlives the dispatcher: other modules drain alongside it,
    // and the events they emit must still wake another instance.
    onApplicationShutdown: async () => {
      await this.stopDispatcher()
      const notifier = this.#notifier
      this.#notifier = undefined
      await notifier?.release()
    },
  }

  /**
   * Starts delivering events on this instance, unless it runs in `server`
   * mode or already delivers.
   */
  protected startDispatcher() {
    if (!this.isWorkerMode) {
      if (
        this.#options.idlePollIntervalMs !== undefined &&
        !this.#options.notifier
      ) {
        this.logger_.warn(
          "The Postgres event bus doesn't deliver on this instance, and without a notifier its events wait for a worker's next poll (idlePollIntervalMs). Set the notifier option."
        )
      }
      return
    }
    if (this.#dispatcher) {
      return
    }

    // The app's config names the app's database, not the module's own.
    this.#pool = ModulesSdkUtils.acquireDispatcherPool(
      this.#ownDatabase ? undefined : this.#config,
      this.#knex,
      { database: this.#database }
    )
    const knex = this.#pool.value ?? this.#knex

    this.#dispatcher = new Dispatcher({
      client: fromKnex(knex),
      transaction: transactionOn(knex),
      owner: this.#owner,
      logger: this.logger_,
      concurrency: this.#options.concurrency ?? DEFAULT_CONCURRENCY,
      pollIntervalMs: this.#options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      idlePollIntervalMs: this.#options.idlePollIntervalMs,
      // A pass that filled this instance's slots left events behind: another
      // instance may take them.
      onBacklog: () => void this.#forwardWake(),
      sampleIn: transactionOn(knex),
      subscriberTimeoutMs:
        this.#options.subscriberTimeoutMs ?? DEFAULT_SUBSCRIBER_TIMEOUT_MS,
      orderingHoldTimeoutMs: this.#options.orderingHoldTimeoutMs,
      acquireTimeoutMs: acquireTimeoutMs(knex),
      deadLetterRetentionDays: retentionDays(
        this.#options.deadLetterRetentionDays
      ),
      deliveredRetentionMinutes: this.#options.deliveredRetentionMinutes ?? 0,
      subscribersOf: (eventName) => this.#queuedSubscribersOf(eventName),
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
    const unsubscribe = this.#unsubscribe
    this.#unsubscribe = undefined
    this.#stopConnectionWatch?.()
    this.#stopConnectionWatch = undefined
    const dispatcher = this.#dispatcher
    const pool = this.#pool
    // Without a dispatcher, wakes that still arrive are left to other workers.
    this.#dispatcher = undefined
    this.#pool = undefined
    const unsubscribed = unsubscribe
      ?.then((leave) => leave?.())
      .catch(() => undefined)

    if (dispatcher) {
      await dispatcher.stop(SHUTDOWN_GRACE_MS)
      // Another instance takes over what only this one knew was coming: rows
      // handed back, retries and delayed events.
      await waitAtMost(systemClock, this.#forwardWake(), REDIS_WAIT_MS)
    }
    await pool?.release()
    if (unsubscribed) {
      await waitAtMost(systemClock, unsubscribed, REDIS_WAIT_MS)
    }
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
    const channel =
      ModulesSdkUtils.databaseChannel(
        NOTIFIER_CHANNEL_PREFIX,
        this.#config,
        // The module's own connection doesn't name the app's database.
        this.#ownDatabase ? undefined : this.#knex
      ) ?? NOTIFIER_CHANNEL_PREFIX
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
          `Event bus notifier lost Redis: until it reconnects, events emitted on other instances wait for this instance's next poll, every ${this.#pollIntervalMs()}ms: ${error.message}`
        ),
    })
  }

  /**
   * Resolves once this instance listens for wakes, or failed to: for tests.
   */
  protected async wakesSubscribed() {
    await this.#unsubscribe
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
    this.#stopConnectionWatch ??= notifier.onConnectionChange?.((connected) => {
      if (connected) {
        // Only if subscribing failed: the driver restores a subscription that
        // was made.
        this.#subscribeToWakes()
      }
      // A pass catches up on the wakes lost while disconnected.
      this.#dispatcher?.wake()
    })
    const subscription = notifier
      .subscribe(
        (message) => {
          if (message.type !== "wake") {
            return
          }
          if ((message as WakeMessage).origin === this.#owner) {
            return
          }
          // A wake it can't act on is left to another worker.
          if (!this.#dispatcher?.hasCapacity()) {
            return
          }
          void this.#claimWake(notifier)
        },
        { target: WAKE_TARGET, events: false }
      )
      .then((unsubscribe) => {
        // Catches up on the wakes sent before the subscription was made.
        this.#dispatcher?.wake()
        return unsubscribe
      })
      .catch((error) => {
        if (this.#unsubscribe === subscription) {
          this.#unsubscribe = undefined
          this.logger_.warn(
            `Event bus: failed to subscribe to wake-ups, polling every ${this.#pollIntervalMs()}ms until Redis reconnects: ${(error as Error)?.message ?? error}`
          )
        }
        return undefined
      })
    this.#unsubscribe = subscription
  }

  async #claimWake(notifier: Notifier) {
    let won = false
    try {
      won = await within(
        notifier.claimWake(this.#owner, this.wakeLockMs_, WAKE_TARGET),
        REDIS_WAIT_MS
      )
    } catch (error) {
      // The claim only spares other workers a pass, so without it every worker
      // looks, rather than none.
      this.logger_.warn(
        `Event bus: failed to claim a wake-up, looking for events anyway: ${(error as Error)?.message ?? error}`
      )
      this.#dispatcher?.wake()
      return
    }
    if (won) {
      this.#wakeOrForward()
    }
  }

  /**
   * Asks a dispatcher to look for due events: this instance's, or another's
   * through the notifier when this one delivers none.
   */
  #wake() {
    if (this.#dispatcher) {
      this.#wakeOrForward()
      return
    }
    void this.#publishWake()
  }

  /**
   * Wakes this instance's dispatcher, and another instance's if this one has
   * no free slot.
   */
  #wakeOrForward() {
    this.#dispatcher?.wake()
    if (!this.#dispatcher?.hasCapacity()) {
      void this.#forwardWake()
    }
  }

  /**
   * Drops this instance's wake claim, which would otherwise stop another
   * instance from winning the wake, then publishes one.
   */
  async #forwardWake() {
    const notifier = this.#notifier?.value
    // Disconnected, the commands would queue until Redis is back, holding up
    // shutdown, and the wake would be lost anyway.
    if (!notifier || notifier.connected?.() === false) {
      return
    }
    await notifier.releaseWake(this.#owner, WAKE_TARGET).catch(() => undefined)
    await this.#publishWake()
  }

  #pollIntervalMs() {
    return (
      this.#options.idlePollIntervalMs ??
      this.#options.pollIntervalMs ??
      DEFAULT_POLL_INTERVAL_MS
    )
  }

  /**
   * Wakes another instance's dispatcher through the notifier, if there is one.
   */
  async #publishWake() {
    await this.#notifier?.value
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
    // Checked before interceptors and in-process subscribers run.
    for (const message of messages) {
      const orderingKey =
        message.options?.orderingKey === undefined
          ? options.orderingKey
          : message.options.orderingKey
      if (orderingKey === undefined || orderingKey === null) {
        continue
      }
      if (typeof orderingKey !== "string" || orderingKey === "") {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `The ordering key of ${message.name} must be a non-empty string, or null for none.`
        )
      }
      if (orderingKey.length > MAX_ORDERING_KEY_LENGTH) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `The ordering key of ${message.name} is ${orderingKey.length} characters long; the Postgres event bus accepts at most ${MAX_ORDERING_KEY_LENGTH}.`
        )
      }
    }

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

    const groupExpiresInMs = this.groupExpiresInMs(options.groupedEventsTTL)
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
      // Interceptors and in-process subscribers see grouped events at
      // release too, so only an event nothing will see is dropped here.
      ...toGroup
        .filter(
          (message) =>
            this.hasQueuedSubscriber(message.name) ||
            this.hasInProcessSubscriber(message.name) ||
            this.interceptorSubscribers_.size > 0
        )
        .map((message) => {
          const delivery = this.resolveDelivery(message, options)
          if (delivery.delayMs > MAX_GROUPED_DELAY_MS) {
            this.warnOnce(
              "grouped-delay",
              `The Postgres event bus caps the delay of grouped events at ${MAX_GROUPED_DELAY_MS}ms.`
            )
          }
          return this.toRow(message, delivery, {
            status: "grouped",
            eventGroupId: message.metadata!.eventGroupId!,
            waitMs: groupExpiresInMs,
            delayMs: Math.min(delivery.delayMs, MAX_GROUPED_DELAY_MS),
          })
        }),
    ]

    if (!rows.length) {
      return
    }

    const ordered = rows.map((row, ord) => ({ ...row, ord }))
    // A grouped event joins its key only when its group is released.
    const isKeyed = (row: (typeof ordered)[number]) =>
      row.status === "pending" && !!row.ordering_key
    const batches = keyBatches(orderingKeysOf(ordered.filter(isKeyed)))
    if (!batches.length) {
      await this.#client.query(INSERT_MESSAGES, [JSON.stringify(ordered)])
    }
    // A key's rows stay in one batch, in emit order; unkeyed rows go with the
    // first.
    let stored = !batches.length
    try {
      for (const [index, batch] of batches.entries()) {
        const inBatch = new Set(batch)
        const part = ordered.filter((row) =>
          isKeyed(row) ? inBatch.has(row.ordering_key!) : index === 0
        )
        await this.#withKeys(batch, stored, (client) =>
          client.query(INSERT_MESSAGES, [JSON.stringify(part)])
        )
        stored = true
      }
    } finally {
      // Also when a later batch failed: the earlier ones are stored.
      if (stored && published.length) {
        this.#wake()
      }
    }
  }

  /**
   * Runs a change to the queues of `keys` under their locks. With `partial`,
   * the call already changed other rows, so a lock timeout is tried again.
   */
  async #withKeys<T>(
    keys: string[],
    partial: boolean,
    run: (client: SqlClient) => Promise<T>
  ): Promise<T> {
    const { result } = await retryLockTimeouts(
      partial ? PARTIAL_LOCK_ATTEMPTS : 1,
      () =>
        withOrderingKeys(
          this.#transaction,
          keys,
          this.#options.orderingLockTimeoutMs ??
            DEFAULT_ORDERING_LOCK_TIMEOUT_MS,
          run
        )
    )
    return result
  }

  /**
   * Makes the group's events deliverable. The rows are taken first, so when a
   * group is released twice only one release runs interceptors and in-process
   * subscribers. Events without a queued subscriber, or whose dedup id is
   * already pending, are dropped. If taking some of the rows fails, those
   * taken are still seen through before the call rejects, and releasing the
   * group again takes the rest.
   */
  async releaseGroupedEvents(eventGroupId: string): Promise<void> {
    if (!eventGroupId) {
      return
    }

    const publishedAt = new Date()
    const rows: ReleasedRow[] = []
    let failure: { error: unknown } | undefined
    try {
      await this.#takeGroup(eventGroupId, publishedAt, rows)
    } catch (error) {
      failure = { error }
    }
    rows.sort((a, b) => (a.id! < b.id! ? -1 : 1))

    const events = rows.map((row) => ({
      name: row.event_name,
      data: row.data,
      metadata: this.parseEventMetadataDates(row.metadata ?? undefined),
    }))
    events.forEach((event) =>
      this.callInterceptors(event, { isGrouped: true, eventGroupId })
    )
    this.runInProcessSubscribers(
      events.map((event) => ({
        ...event,
        metadata: { ...event.metadata, published_at: publishedAt },
      }))
    )
    if (rows.some((row) => row.released)) {
      this.#wake()
    }
    if (failure) {
      throw failure.error
    }
  }

  /**
   * Takes the group's rows into `taken`, releasing those with a queued subscriber. The
   * first pass takes the rows without an ordering key, and reports the keys of
   * the rest, which passes under those keys' lock take, a batch of keys each:
   * a group without keyed rows is released in one statement. A keyed row
   * added to the group with a new key during a pass needs another pass, which
   * `MAX_RELEASE_PASSES` allows beyond the batches.
   */
  async #takeGroup(
    eventGroupId: string,
    publishedAt: Date,
    taken: ReleasedRow[]
  ) {
    let keys: string[] = []
    let left: string[] = []
    let passes = MAX_RELEASE_PASSES
    for (let pass = 0; pass < passes; pass++) {
      const release = (client: SqlClient) =>
        client.query<ReleasedRow>(RELEASE_GROUP, [
          eventGroupId,
          this.queuedEventNames(),
          publishedAt.toISOString(),
          keys,
        ])
      const { rows } = keys.length
        ? // The callers of a release only log its failure, so it tries hard.
          await this.#withKeys(keys, true, release)
        : await release(this.#client)
      taken.push(...rows.filter((row) => row.id !== null))
      left = rows[0]?.keys_left ?? []
      if (pass === 0) {
        passes += Math.max(0, keyBatches(left).length - 1)
      }
      keys = left.slice(0, MAX_KEYS_PER_TRANSACTION)
      if (!keys.length) {
        break
      }
    }
    if (left.length) {
      this.logger_.warn(
        `Event bus: ${left.length} ordering key(s) of group ${eventGroupId} got rows while the group was released, and they stay grouped; release the group again to deliver them.`
      )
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
    const keys = (
      await this.#client.query<{ key: string }>(DEAD_ORDERING_KEYS, [ids])
    ).rows.map(({ key }) => key)
    const retried: string[] = []
    // Unkeyed dead letters first, then a batch of keys per transaction. Only
    // dead letters of the locked keys are retried, so one that became dead
    // after the keys were read stays dead.
    try {
      for (const batch of [null, ...keyBatches(keys)]) {
        const retry = (client: SqlClient) =>
          client.query<{ id: string }>(RETRY_DEAD, [ids, batch])
        const retryOnce = async () =>
          batch
            ? (await this.#withKeys(batch, retried.length > 0, retry)).rows
            : (await retry(this.#client)).rows
        let rows: { id: string }[]
        try {
          rows = await retryOnce()
        } catch (error) {
          if ((error as { code?: string }).code !== UNIQUE_VIOLATION) {
            throw error
          }
          // A row with the same dedup id became pending after the check: the
          // second run sees it and leaves that dead letter dead.
          rows = await retryOnce()
        }
        retried.push(...rows.map((row) => row.id))
      }
    } finally {
      // Also when a later batch failed: the earlier ones are pending.
      if (retried.length) {
        this.#wake()
      }
    }
    return retried
  }

  async listAndCountFailedEvents(
    filters: EventBusTypes.FilterableFailedEventProps = {},
    config: { skip?: number; take?: number; order?: "ASC" | "DESC" } = {}
  ) {
    return await this.#storedEvents.listAndCountFailed(filters, config)
  }

  async retrieveFailedEvent(id: string) {
    return await this.#storedEvents.retrieveFailed(id)
  }

  async countFailedEventsBySubscriber() {
    return await this.#storedEvents.countFailedBySubscriber()
  }

  async previewFailedEventsRetry(
    filters: EventBusTypes.FilterableFailedEventProps
  ) {
    return await this.#storedEvents.previewRetry(filters)
  }

  async retryFailedEvents(filters: EventBusTypes.FilterableFailedEventProps) {
    return await this.#storedEvents.retryFailed(filters)
  }

  async discardFailedEvents(ids: string[]) {
    return await this.#storedEvents.discardFailed(ids)
  }

  async listAndCountDeliveredEvents(
    filters: EventBusTypes.FilterableDeliveredEventProps = {},
    config: { skip?: number; take?: number; order?: "ASC" | "DESC" } = {}
  ) {
    return await this.#storedEvents.listAndCountDelivered(filters, config)
  }

  async retrieveDeliveredEvent(id: string) {
    return await this.#storedEvents.retrieveDelivered(id)
  }

  async listAndCountQueuedEvents(
    filters: EventBusTypes.FilterableQueuedEventProps = {},
    config: { skip?: number; take?: number } = {}
  ) {
    return await this.#storedEvents.listAndCountQueued(filters, config)
  }

  async retrieveQueueSummary() {
    return await this.#storedEvents.summarizeQueue()
  }

  #queuedSubscribersOf(eventName: string) {
    return [
      ...(this.eventToSubscribersMap.get(eventName) ?? []),
      ...(this.eventToSubscribersMap.get("*") ?? []),
    ]
  }

  private hasQueuedSubscriber(eventName: string) {
    // In-process subscribers are not in this map, so an event only they
    // subscribe to is not stored.
    return (
      !!this.eventToSubscribersMap.get(eventName)?.length ||
      !!this.eventToSubscribersMap.get("*")?.length
    )
  }

  private hasInProcessSubscriber(eventName: string) {
    return (
      !!this.inProcessSubscribers_.get(eventName)?.length ||
      !!this.inProcessSubscribers_.get("*")?.length
    )
  }

  /**
   * The event names a release keeps, or null for all when a wildcard
   * subscriber is queued.
   */
  private queuedEventNames(): string[] | null {
    if (this.eventToSubscribersMap.get("*")?.length) {
      return null
    }
    return [...this.eventToSubscribersMap]
      .filter(([, subscribers]) => subscribers.length)
      .map(([eventName]) => String(eventName))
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
    for (const key of delivery.clamped) {
      this.logger_.warn(
        `The Postgres event bus lowers the "${key}" of ${message.name} to its maximum of ${MAX_DELAY_MS}ms.`
      )
    }
    return delivery
  }

  private groupExpiresInMs(ttl: unknown): number {
    const ttlMs = Number(ttl) * 1000
    if (!(ttlMs > MIN_GROUP_RETENTION_MS)) {
      return MIN_GROUP_RETENTION_MS
    }
    if (ttlMs > MAX_DELAY_MS) {
      this.warnOnce(
        "groupedEventsTTL-max",
        `The Postgres event bus lowers "groupedEventsTTL" to its maximum of ${MAX_DELAY_MS / 1000}s.`
      )
      return MAX_DELAY_MS
    }
    return ttlMs
  }

  private toRow(
    message: Message<unknown>,
    delivery: DeliveryOptions,
    {
      status,
      eventGroupId,
      waitMs,
      delayMs,
    }: {
      status: "pending" | "grouped"
      eventGroupId?: string
      waitMs: number
      delayMs?: number
    }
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
      delay_ms: delayMs || null,
      delete_on_delivery: delivery.deleteOnDelivery,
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

/**
 * Rejects when the promise takes longer than `ms`.
 */
async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`no answer from Redis in ${ms}ms`)),
          ms
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

function retentionDays(days: number | undefined) {
  return Number.isInteger(days) && days! >= 1
    ? days!
    : DEFAULT_DEAD_LETTER_RETENTION_DAYS
}

function orderingKeysOf(rows: { ordering_key: string | null }[]): string[] {
  return [
    ...new Set(
      rows.flatMap((row) => (row.ordering_key ? [row.ordering_key] : []))
    ),
  ]
}

/**
 * A default ordering key would put every event on one key, delivering the
 * whole bus one event at a time. The type leaves it out; a config written in
 * JavaScript can still set it.
 */
function withoutDefaultOrderingKey(
  options: EventBusPostgresModuleOptions,
  logger: Logger
): EventBusPostgresModuleOptions {
  const jobOptions = options.jobOptions as
    | (EventBusPostgresModuleOptions["jobOptions"] & { orderingKey?: unknown })
    | undefined
  if (jobOptions?.orderingKey === undefined) {
    return options
  }
  logger.warn(
    'The Postgres event bus ignores "orderingKey" in jobOptions: set it per emit or message.'
  )
  const { orderingKey: _orderingKey, ...rest } = jobOptions
  return { ...options, jobOptions: rest }
}
