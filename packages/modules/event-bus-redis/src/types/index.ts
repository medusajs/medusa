// TODO: Comment temporarely and we will re enable it in the near future #14478
// import type { EventBusEventsOptions } from "@medusajs/types"

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import type { ModuleOptions } from "@medusajs/types"

import {
  BulkJobOptions,
  DeduplicationOptions,
  Job,
  JobsOptions,
  QueueOptions,
  WorkerOptions,
} from "bullmq"
import { RedisOptions } from "ioredis"

/**
 * What a job stores: the event without its name, which is the job's name.
 */
export type JobData<T> = {
  /**
   * @deprecated Never stored: the event's name is the job's name.
   */
  eventName?: string
  data: T
  metadata?: Record<string, unknown>
  completedSubscriberIds?: string[] | undefined
}

export type LegacyJobOptions = {
  /**
   * @deprecated Use `deduplication` instead.
   */
  debounce?: DeduplicationOptions
}

export type Options = BulkJobOptions &
  LegacyJobOptions & {
    groupedEventsTTL?: number
    internal?: boolean
  }

export type BullJob<T> = {
  data: JobData<T>
  opts: Job["opts"] & Options
} & Job

export type EmitOptions = JobsOptions & LegacyJobOptions

export type MoveQueuedEventsOptions = {
  /**
   * @defaultValue 60000
   */
  intervalMs?: number
  /**
   * How long moving goes on after the start, and after the last move that
   * found events or failed.
   *
   * @defaultValue 300000 (5 minutes)
   */
  windowMs?: number
  /**
   * How many events are moved at most at once.
   *
   * @defaultValue 500
   */
  batchSize?: number
}

export type EventBusRedisModuleOptions = {
  /**
   * Queue name for the event bus
   */
  queueName?: string

  /**
   * Options for BullMQ Queue instance
   * @see https://api.docs.bullmq.io/interfaces/v5.QueueOptions.html
   */
  queueOptions?: Omit<QueueOptions, "connection">

  /**
   * Options for BullMQ Worker instance
   * @see https://api.docs.bullmq.io/interfaces/v5.WorkerOptions.html
   */
  workerOptions?: Omit<WorkerOptions, "connection">

  /**
   * Redis connection string
   */
  redisUrl?: string

  /**
   * Redis client options
   */
  redisOptions?: RedisOptions

  /**
   * Global options passed to all `EventBusService.emit` in the core as well as your own emitters. The options are forwarded to Bull's `Queue.add` method.
   *
   * The global options can be overridden by passing options to `EventBusService.emit` directly.
   *
   * Example
   * ```js
   * {
   *    removeOnComplete: { age: 10 },
   * }
   * ```
   *
   * @see https://api.docs.bullmq.io/interfaces/BaseJobOptions.html
   */
  jobOptions?: EmitOptions

  /**
   * Moves the events left in the queue to the application's event bus
   * instead of delivering them, for a switch to an event bus that imports
   * them, such as `@medusajs/medusa/event-bus-postgres`. Register this module
   * under its own key next to the new event bus:
   *
   * ```js
   * modules: [
   *   { resolve: "@medusajs/medusa/event-bus-postgres" },
   *   {
   *     key: "event_bus_redis_queue",
   *     resolve: "@medusajs/medusa/event-bus-redis",
   *     options: { redisUrl: process.env.REDIS_URL, moveQueuedEvents: true },
   *   },
   * ]
   * ```
   *
   * Instances in worker or shared mode then move the queued events at start
   * and every `intervalMs`, until `windowMs` passes without a move that found
   * events or failed. The module starts no worker. Grouped events not
   * released yet are not moved. If the module had a custom `queueName` or
   * `queueOptions.prefix`, give it the same ones.
   */
  moveQueuedEvents?: boolean | MoveQueuedEventsOptions

  // eventOptions?: EventBusEventsOptions
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-redis": EventBusRedisModuleOptions
    "@medusajs/medusa/event-bus-redis": EventBusRedisModuleOptions
  }
}
