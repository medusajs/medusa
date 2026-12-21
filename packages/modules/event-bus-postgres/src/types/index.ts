import type {
  IEventBusModuleService,
  ModulesSdkTypes,
} from "@medusajs/framework/types"

/**
 * How long to wait before retrying a failed delivery, as in BullMQ: a number
 * of milliseconds is a fixed delay, and `exponential` doubles `delay` for
 * every failed attempt.
 */
export type EventBusBackoff =
  | number
  | {
      type: "fixed" | "exponential"
      delay?: number
    }

/**
 * The emit options this provider reads. Others, such as BullMQ options, are
 * ignored with a warning.
 */
export type EventBusPostgresEmitOptions = {
  /**
   * How many times the event's subscribers are attempted before it becomes a
   * dead letter.
   *
   * @defaultValue 1
   */
  attempts?: number
  backoff?: EventBusBackoff
  /**
   * Marks the event as internal: its default priority becomes the lowest,
   * `EventPriority.LOWEST`, as in the Redis provider.
   */
  internal?: boolean
  /**
   * How long to wait before the event can be delivered, in milliseconds. For
   * a grouped event, the wait starts when its group is released, and is at
   * most about 24 days.
   */
  delay?: number
  /**
   * From 1 to `EventPriority.LOWEST`: a lower number is delivered first. An
   * invalid value falls back to `EventPriority.DEFAULT` with a warning.
   *
   * @defaultValue `EventPriority.DEFAULT` (100), or `EventPriority.LOWEST`
   * when `internal` is set
   */
  priority?: number
  /**
   * Drops the event while an earlier one with the same `jobId` is still
   * pending. Once that one is delivered or dead, the id is free again.
   */
  jobId?: string
  /**
   * Drops the event while an earlier one with the same deduplication id is
   * still pending. Only `id` is read: windows that outlast the message
   * (`ttl`) and debounce modes are not supported.
   */
  deduplication?: { id: string; [key: string]: unknown }
  /**
   * @deprecated Use `deduplication` instead.
   */
  debounce?: { id: string; [key: string]: unknown }
  /**
   * How long a group of grouped events is kept without being released or
   * cleared, in seconds. Groups are kept at least 24 hours, so only a longer
   * value changes anything.
   */
  groupedEventsTTL?: number
  [key: string]: unknown
}

export type EventBusPostgresModuleOptions = {
  /**
   * How many events an instance delivers at once.
   *
   * @defaultValue 10
   */
  concurrency?: number
  /**
   * How often an idle dispatcher checks for due events, in milliseconds.
   * Not used with `idlePollIntervalMs`.
   *
   * @defaultValue 1000
   */
  pollIntervalMs?: number
  /**
   * Turns on idle mode, for databases that suspend when unused (such as
   * Neon's scale to zero), and sets how often an idle dispatcher checks for
   * due events, in milliseconds, in place of `pollIntervalMs`.
   *
   * After each pass, the dispatcher reads when the next event is due and
   * sleeps until then. With nothing pending, it runs no query until an emit
   * on the same instance, a wake through `notifier`, or this interval.
   * Maintenance runs only while the database is in use, at least every 12
   * hours. Events emitted on a `server` instance reach a worker only through
   * `notifier` or this interval, so split deployments set `notifier`.
   *
   * Set it above the database's suspend delay (5 minutes on Neon), or polls
   * keep it awake.
   */
  idlePollIntervalMs?: number
  /**
   * Wakes the dispatchers of other instances when an event is emitted, so
   * events emitted on a `server` instance are delivered at once. A lost wake
   * only delays delivery until the next poll. Shares its connections with
   * the workflows module's notifier when both use the same URL.
   */
  notifier?: EventBusPostgresNotifierOptions
  /**
   * Stores events in a database of their own, as with any module's
   * `database` option, instead of the application's. The module's
   * migrations run there, and the dispatchers open their pool there. As for
   * other modules, `EVENT_BUS_DATABASE_*` environment variables fill in the
   * settings this option leaves out; they don't turn the mode on alone.
   */
  database?: ModulesSdkTypes.ModuleServiceInitializeOptions["database"]
  /**
   * How long a subscriber may run before its attempt counts as failed, in
   * milliseconds.
   *
   * @defaultValue 60000
   */
  subscriberTimeoutMs?: number
  /**
   * How many days dead letters are kept. They hold the event's data and
   * metadata and the subscribers' error messages.
   *
   * @defaultValue 30
   */
  deadLetterRetentionDays?: number
  /**
   * Defaults for every emitted event. Options passed to `emit` override them.
   */
  jobOptions?: Pick<
    EventBusPostgresEmitOptions,
    "attempts" | "backoff" | "delay" | "priority"
  >
  /**
   * Where `@medusajs/medusa`'s `move-redis-event-bus-jobs` migration script
   * reads the Redis event bus's queue on the first `db:migrate` after a
   * switch from it, or `false` to skip the move.
   */
  moveRedisQueue?: false | EventBusPostgresRedisQueueSource
}

export type EventBusPostgresRedisQueueSource = {
  /**
   * @defaultValue `EVENTS_REDIS_URL`, then `projectConfig.redisUrl`, then
   * `REDIS_URL`
   */
  redisUrl?: string
  /**
   * ioredis options, as the Redis event bus's `redisOptions`, such as `tls`
   * or `family`.
   */
  redisOptions?: Record<string, unknown>
  /**
   * The Redis event bus's `queueName`.
   *
   * @defaultValue "events-queue"
   */
  queueName?: string
  /**
   * The Redis event bus's `queueOptions.prefix`.
   *
   * @defaultValue "RedisEventBusService"
   */
  prefix?: string
}

export type EventBusPostgresNotifierOptions = {
  type: "redis"
  url: string
}

/**
 * An event whose delivery failed for good.
 */
export type EventBusDeadLetter = {
  id: string
  name: string
  data: unknown
  metadata: Record<string, unknown> | null
  /**
   * Failed attempts.
   */
  attempts: number
  /**
   * Subscribers that succeeded. Retrying the dead letter skips them.
   */
  completed_subscriber_ids: string[]
  last_error: string | null
  failed_at: Date
}

/**
 * An event queued by another event bus, such as a job left in the Redis
 * provider's queue when a project switches to this provider, imported with
 * the progress it had made.
 */
export type ImportedEventBusMessage = {
  /**
   * Identifies the event in its source queue. Importing the same id again
   * inserts nothing while the first import is still stored.
   */
  sourceId: string
  name: string
  data: unknown
  metadata?: Record<string, unknown> | null
  /**
   * Read as by `emit`: `attempts`, `backoff`, `priority`, `internal`, `jobId`
   * and `deduplication`, with the module's `jobOptions` filling in what's
   * missing. `delay` is ignored: `availableAt` sets when the event is due.
   */
  options?: EventBusPostgresEmitOptions
  /**
   * Failed attempts so far. The event keeps at least one more attempt.
   *
   * @defaultValue 0
   */
  attemptsMade?: number
  /**
   * Subscribers that already succeeded. They don't run again.
   */
  completedSubscriberIds?: string[]
  /**
   * When the event is due.
   *
   * @defaultValue now
   */
  availableAt?: Date
  /**
   * The event's place among all the events imported from its source, which
   * orders events due at the same time across calls.
   *
   * @defaultValue its index in the call
   */
  position?: number
}

export type ListDeadLettersOptions = {
  eventName?: string
  /**
   * At most 500.
   *
   * @defaultValue 50
   */
  limit?: number
  offset?: number
}

/**
 * The Postgres event bus, with the dead-letter methods only this provider has.
 * Resolve it as `container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)`.
 */
export interface IPostgresEventBusService extends IEventBusModuleService {
  /**
   * Lists events whose delivery failed for good, newest first. They are kept
   * for `deadLetterRetentionDays`.
   */
  listDeadLetters(
    options?: ListDeadLettersOptions
  ): Promise<EventBusDeadLetter[]>
  /**
   * Queues dead letters for delivery again, with their attempts reset. Only
   * the subscribers that had not succeeded run. Returns the ids that were
   * dead letters.
   */
  retryDeadLetters(ids: string[]): Promise<string[]>
  /**
   * Stores events queued by another event bus, such as the Redis provider's
   * jobs at a switch. Events due at the same time are claimed in the order
   * given. Returns how many were inserted.
   */
  importMessages(messages: ImportedEventBusMessage[]): Promise<number>
  /**
   * Deletes imported events, by `sourceId`, that are still pending and not
   * claimed, such as those whose source job stayed queued. Returns how many
   * were deleted.
   */
  deleteImportedMessages(sourceIds: string[]): Promise<number>
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-postgres": EventBusPostgresModuleOptions
    "@medusajs/medusa/event-bus-postgres": EventBusPostgresModuleOptions
  }
}
