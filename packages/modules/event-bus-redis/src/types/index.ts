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
    orderingKey?: string
  }

export type BullJob<T> = {
  data: JobData<T>
  opts: Job["opts"] & Options
} & Job

export type EmitOptions = JobsOptions & LegacyJobOptions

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

  // eventOptions?: EventBusEventsOptions
}

declare module "@medusajs/types" {
  interface ModuleOptions {
    "@medusajs/event-bus-redis": EventBusRedisModuleOptions
    "@medusajs/medusa/event-bus-redis": EventBusRedisModuleOptions
  }
}
