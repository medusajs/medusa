import type {
  EventBusTypes,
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
 *
 * `orderingKey` delivers the events of a key one at a time, in the order the
 * event bus received them. A grouped event joins its key when its group is
 * released, and a retried dead letter when it is retried. `null` means no
 * key, also overriding one passed to `emit`. Any other value that isn't a
 * string of 1 to 512 characters fails the emit.
 */
export type EventBusPostgresEmitOptions = EventBusTypes.EventBusEmitOptions & {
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
   * Deletes the event once it's delivered, whatever the module's
   * `deliveredRetentionMinutes`, such as one whose data holds a secret. One whose
   * delivery fails for good is still kept, as a dead letter.
   */
  deleteOnDelivery?: boolean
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
   * milliseconds. It keeps running, and for an event with an ordering key,
   * the key's next event waits until it returns (see
   * `orderingHoldTimeoutMs`). If it then succeeds, it isn't run again.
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
   * How many minutes delivered events are kept, to debug what your application
   * emitted. They hold the event's data and metadata, and take storage: about
   * 0.7 KB for an event with a small payload. The `deleteOnDelivery` emit option
   * leaves an event out. Expired events are deleted every few minutes.
   *
   * @defaultValue `0`: events are deleted once delivered.
   */
  deliveredRetentionMinutes?: number
  /**
   * How long an emit, group release or dead-letter retry waits for the locks
   * of its events' ordering keys, in milliseconds, while holding a connection
   * of the application's pool. Past it, the call fails. The limit is for all
   * the locks of a transaction, of at most 500 keys. A call that already
   * stored or released other events waits up to 3 times.
   *
   * @defaultValue 5000
   */
  orderingLockTimeoutMs?: number
  /**
   * How long an event with an ordering key waits for a subscriber that ran
   * past `subscriberTimeoutMs` to return, in milliseconds. Past it, the
   * attempt is recorded as failed and the key continues, so its next event
   * can overlap with that subscriber. By default it waits until the
   * subscriber returns or the instance stops.
   */
  orderingHoldTimeoutMs?: number
  /**
   * Defaults for every emitted event. Options passed to `emit` override them.
   */
  jobOptions?: Pick<
    EventBusPostgresEmitOptions,
    "attempts" | "backoff" | "delay" | "priority"
  >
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
 * The Postgres event bus, with the methods only this provider has.
 * Resolve it as `container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)`.
 */
export interface IPostgresEventBusService
  extends
    Omit<IEventBusModuleService, keyof EventBusTypes.IEventBusStoredEvents>,
    EventBusTypes.IEventBusStoredEvents {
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
   * dead letters. One with no registered subscriber left to run is dropped as
   * delivered; `retryFailedEvents` keeps it instead.
   */
  retryDeadLetters(ids: string[]): Promise<string[]>
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-postgres": EventBusPostgresModuleOptions
    "@medusajs/medusa/event-bus-postgres": EventBusPostgresModuleOptions
  }
}
