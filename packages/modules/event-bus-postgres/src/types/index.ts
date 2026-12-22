import type { IEventBusModuleService } from "@medusajs/framework/types"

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
   *
   * @defaultValue 1000
   */
  pollIntervalMs?: number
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
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-postgres": EventBusPostgresModuleOptions
    "@medusajs/medusa/event-bus-postgres": EventBusPostgresModuleOptions
  }
}
