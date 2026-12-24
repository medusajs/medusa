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

export type JobData<T> = {
  eventName: string
  data: T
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
    /**
     * Orders deliveries on the Postgres event bus. Accepted so that emits work
     * with either provider, but removed before the job reaches BullMQ: events
     * of a key are not ordered here.
     */
    orderingKey?: string | null
  }

export type BullJob<T> = {
  data: JobData<T>
  opts: Job["opts"] & Options
} & Job

export type EmitOptions = JobsOptions & LegacyJobOptions

export type DrainOptions = {
  /**
   * How long the worker delivers the queue's jobs after the application
   * starts, in milliseconds.
   *
   * @defaultValue 600000
   */
  durationMs?: number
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
   * Only delivers the events left in the queue, with the subscribers of the
   * application's event bus, for a switch to another event bus such as
   * `@medusajs/medusa/event-bus-postgres`. Register this module under its own
   * key next to the new event bus, with the `queueName` and `queueOptions` it
   * had:
   *
   * ```js
   * modules: [
   *   { resolve: "@medusajs/medusa/event-bus-postgres" },
   *   {
   *     key: "event_bus_redis_drain",
   *     resolve: "@medusajs/medusa/event-bus-redis",
   *     options: { redisUrl: process.env.REDIS_URL, drainOnly: true },
   *   },
   * ]
   * ```
   *
   * Its worker and shared instances deliver the queue's jobs as usual, and
   * log what's left every minute. After `durationMs` (default 10 minutes)
   * the worker stops, and jobs still queued, such as events delayed past
   * then, stay in Redis. Grouped events not released yet are not delivered.
   */
  drainOnly?: boolean | DrainOptions

  // eventOptions?: EventBusEventsOptions
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-redis": EventBusRedisModuleOptions
    "@medusajs/medusa/event-bus-redis": EventBusRedisModuleOptions
  }
}
