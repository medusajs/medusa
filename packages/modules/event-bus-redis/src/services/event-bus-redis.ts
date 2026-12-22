import {
  Event,
  IEventBusModuleService,
  // TODO: Comment temporarely and we will re enable it in the near future #14478
  // EventBusEventsOptions,
  InternalModuleDeclaration,
  Logger,
  Message,
} from "@medusajs/framework/types"
import {
  AbstractEventBusModuleService,
  EventPriority,
  isPresent,
  Modules,
  promiseAll,
} from "@medusajs/framework/utils"
import {
  BulkJobOptions,
  Queue,
  QueueOptions,
  Worker,
  WorkerOptions,
} from "bullmq"
import { Redis } from "ioredis"
import {
  BullJob,
  EmitOptions,
  EventBusRedisModuleOptions,
  LegacyJobOptions,
  Options,
} from "../types"
import {
  QueuedEventsSweeper,
  sweepQueuedEvents,
} from "../utils/sweep-queued-events"

type InjectedDependencies = {
  logger: Logger
  eventBusRedisConnection: Redis
  eventBusRedisQueueName: string
  eventBusRedisQueueOptions: Omit<QueueOptions, "connection">
  eventBusRedisWorkerOptions: Omit<WorkerOptions, "connection">
  eventBusRedisJobOptions: EmitOptions
  [Modules.EVENT_BUS]?: IEventBusModuleService
}

type IORedisEventType<T = unknown> = {
  name: string
  data: Omit<Event<T>, "name"> // See comment in `buildEvents` method
  opts: BulkJobOptions & LegacyJobOptions
}

const GROUPED_EVENTS_CHUNK_SIZE = 1000

/**
 * Can keep track of multiple subscribers to different events and run the
 * subscribers when events happen. Events will run asynchronously.
 */
// eslint-disable-next-line max-len
export default class RedisEventBusService extends AbstractEventBusModuleService {
  protected readonly logger_: Logger
  protected readonly eventBusRedisConnection_: Redis

  protected readonly queueName_: string
  protected readonly queueOptions_: Omit<QueueOptions, "connection">
  protected readonly workerOptions_: Omit<WorkerOptions, "connection">
  protected readonly jobOptions_: EmitOptions
  // TODO: Comment temporarely and we will re enable it in the near future #14478
  // private readonly eventOptions_: EventBusEventsOptions

  protected queue_: Queue
  protected bullWorker_: Worker
  protected readonly moduleOptions_: EventBusRedisModuleOptions
  protected readonly dependencies_: InjectedDependencies
  protected sweeper_?: QueuedEventsSweeper
  protected readonly supportsInProcessSubscribers = true

  constructor(
    {
      logger,
      eventBusRedisConnection,
      eventBusRedisQueueName,
      eventBusRedisQueueOptions,
      eventBusRedisWorkerOptions,
      eventBusRedisJobOptions,
    }: InjectedDependencies,
    moduleOptions: EventBusRedisModuleOptions = {},
    _moduleDeclaration: InternalModuleDeclaration
  ) {
    // @ts-ignore
    super(...arguments)

    this.eventBusRedisConnection_ = eventBusRedisConnection
    this.logger_ = logger
    this.moduleOptions_ = moduleOptions
    this.dependencies_ = arguments[0]

    this.queueName_ = eventBusRedisQueueName ?? "events-queue"
    this.queueOptions_ = eventBusRedisQueueOptions ?? {}
    this.workerOptions_ = eventBusRedisWorkerOptions ?? {}
    this.jobOptions_ = eventBusRedisJobOptions ?? {}
    // TODO: Comment temporarely and we will re enable it in the near future #14478
    // this.eventOptions_ =
    //   _moduleOptions.eventOptions ??
    //   _moduleDeclaration.options?.eventOptions ??
    //   {}

    this.queue_ = new Queue(this.queueName_, {
      prefix: `${this.constructor.name}`,
      ...this.queueOptions_,
      connection: eventBusRedisConnection,
    })

    // Register our worker to handle emit calls. Moving the queued events
    // instead must not start one: its subscribers are on the other event bus,
    // so it would complete jobs without delivering them.
    if (this.isWorkerMode && !moduleOptions.moveQueuedEvents) {
      this.bullWorker_ = new Worker(this.queueName_, this.worker_, {
        prefix: `${this.constructor.name}`,
        ...this.workerOptions_,
        connection: eventBusRedisConnection,
        autorun: false,
      })
    }
  }

  __hooks = {
    onApplicationStart: async () => {
      if (this.moduleOptions_.moveQueuedEvents) {
        this.startMovingQueuedEvents()
        return
      }

      if (!this.bullWorker_) {
        return
      }

      // `run()` only resolves when the worker is closed and must not be awaited
      // during application startup. See https://github.com/taskforcesh/bullmq/issues/2128
      void this.bullWorker_.run().catch((error) => {
        this.logger_.error(
          `Error running event bus worker: ${error.message}`,
          error
        )
      })
    },
    onApplicationShutdown: async () => {
      await this.sweeper_?.stop()
      await this.queue_.close()
      // eslint-disable-next-line max-len
      this.eventBusRedisConnection_.disconnect()
    },
    onApplicationPrepareShutdown: async () => {
      await this.sweeper_?.stop()
      await this.bullWorker_?.close()
    },
  }

  protected startMovingQueuedEvents() {
    if (!this.isWorkerMode) {
      return
    }

    const target = this.dependencies_[Modules.EVENT_BUS]
    if (
      !target ||
      target === this ||
      !target.importMessages ||
      !target.deleteImportedMessages
    ) {
      this.logger_.warn(
        `The Redis event bus can't move its queued events: the application's event bus doesn't import events from another event bus. Use an event bus that does, such as @medusajs/medusa/event-bus-postgres.`
      )
      return
    }

    const { moveQueuedEvents, redisUrl, redisOptions } = this.moduleOptions_
    this.sweeper_ = sweepQueuedEvents(
      {
        ...(typeof moveQueuedEvents === "object" ? moveQueuedEvents : {}),
        redisUrl: redisUrl!,
        redisOptions,
        queueName: this.queueName_,
        prefix: this.queueOptions_.prefix ?? this.constructor.name,
        logger: this.logger_,
      },
      {
        importMessages: (events) => target.importMessages!(events),
        deleteImportedMessages: (sourceIds) =>
          target.deleteImportedMessages!(sourceIds),
      }
    )
  }

  /**
   * Build events for queue processing with priority handling.
   *
   * Priority levels (lower number = higher priority):
   * - 10: Critical business events (e.g., order placed)
   * - 100: Default priority for normal events (default)
   * - 2,097,151: Lowest priority for internal events
   *
   * Priority override hierarchy (highest to lowest precedence):
   * 1. Message-level options (eventData.options.priority)
   * 2. Emit-level options (options.priority)
   * 3. Module-level job options (this.jobOptions_.priority)
   * 4. Internal flag default (options.internal ? EventPriority.LOWEST : EventPriority.DEFAULT)
   */
  private buildEvents<T>(
    eventsData: Message<T>[],
    options: Options = {}
  ): IORedisEventType<T>[] {
    const opts = {
      // default options
      removeOnComplete: true,
      attempts: 1,
      priority: options.internal ? EventPriority.LOWEST : EventPriority.DEFAULT,
      // global options
      ...this.jobOptions_,
      ...options,
    }

    return eventsData.map((eventData) => {
      // We want to preserve event data + metadata. However, bullmq only allows for a single data field.
      // Therefore, upon adding jobs to the queue we will serialize the event data and metadata into a single field
      // and upon processing the job, we will deserialize it back into the original format expected by the subscribers.
      const event = {
        data: eventData.data,
        metadata: eventData.metadata,
      }

      const finalOptions: IORedisEventType<T>["opts"] = {
        ...opts,
        ...eventData.options,
      }

      // TODO: Comment temporarely and we will re enable it in the near future #14478
      // finalOptions.priority =
      //   eventData.options?.priority ??
      //   this.eventOptions_[eventData.name]?.priority

      if (
        finalOptions.priority != undefined &&
        (finalOptions.priority < 1 ||
          finalOptions.priority > EventPriority.LOWEST)
      ) {
        this.logger_.warn(
          `Invalid priority value: ${finalOptions.priority} for event ${eventData.name}. Must be between 1 and ${EventPriority.LOWEST}`
        )
        finalOptions.priority = EventPriority.DEFAULT
        this.logger_.warn(
          `Setting priority to default value: ${EventPriority.DEFAULT} for event ${eventData.name}`
        )
      }

      return {
        data: event,
        name: eventData.name,
        opts: finalOptions,
      } as IORedisEventType<T>
    })
  }

  /**
   * Emit a single or number of events
   * @param eventsData
   * @param options
   */
  async emit<T = unknown>(
    eventsData: Message<T> | Message<T>[],
    options: Options = {}
  ): Promise<void> {
    let eventsDataArray = (
      Array.isArray(eventsData) ? eventsData : [eventsData]
    ).map((eventData) => ({
      ...eventData,
      metadata: this.withCreatedAtMetadata(eventData.metadata),
    }))

    const { groupedEventsTTL = 600 } = options
    delete options.groupedEventsTTL

    const eventsToEmit = eventsDataArray.filter(
      (eventData) => !isPresent(eventData.metadata?.eventGroupId)
    )

    const eventsToGroup = eventsDataArray.filter((eventData) =>
      isPresent(eventData.metadata?.eventGroupId)
    )

    const groupEventsMap = new Map<string, Message<T>[]>()

    for (const event of eventsToGroup) {
      const groupId = event.metadata?.eventGroupId!
      const groupEvents = groupEventsMap.get(groupId) ?? []

      groupEvents.push(event)
      groupEventsMap.set(groupId, groupEvents)
    }

    const promises: Promise<unknown>[] = []

    if (eventsToEmit.length) {
      eventsToEmit.forEach((eventData) =>
        this.callInterceptors(eventData, { isGrouped: false })
      )

      this.runInProcessSubscribers(
        eventsToEmit.map(({ options, ...eventData }) => ({
          ...eventData,
          metadata: this.withPublishedAtMetadata(eventData.metadata),
        }))
      )

      // In-process subscribers are not in this map, so an event only they
      // subscribe to is not queued.
      const eventsWithSubscribers = eventsToEmit
        .filter((eventData) => {
          const eventSubscribers =
            this.eventToSubscribersMap.get(eventData.name) || []
          const wildcardSubscribers = this.eventToSubscribersMap.get("*") || []
          return eventSubscribers.length || wildcardSubscribers.length
        })
        .map((eventData) => ({
          ...eventData,
          metadata: this.withPublishedAtMetadata(eventData.metadata),
        }))

      if (eventsWithSubscribers.length) {
        const emitData = this.buildEvents(eventsWithSubscribers, options)
        promises.push(this.addJobs(emitData))
      }
    }

    for (const [groupId, events] of groupEventsMap.entries()) {
      if (!events?.length) {
        continue
      }

      const eventsData = this.buildEvents(events, options)

      promises.push(this.groupEvents(groupId, eventsData, groupedEventsTTL))
    }

    await promiseAll(promises)
  }

  private async addJobs<T>(events: IORedisEventType<T>[]) {
    const jobs = events.map(({ opts, ...event }) => {
      const { debounce, ...jobOpts } = opts

      return {
        ...event,
        opts: {
          ...jobOpts,
          // BullMQ v6 rejects custom job ids that contain ":" and removed `debounce`
          jobId: jobOpts.jobId?.replaceAll(":", "|"),
          deduplication: jobOpts.deduplication ?? debounce,
        },
      }
    })

    return await this.queue_.addBulk(jobs)
  }

  private async groupEvents<T = unknown>(
    eventGroupId: string,
    events: IORedisEventType<T>[],
    ttl: number
  ) {
    const key = `staging:${eventGroupId}`
    const pipeline = this.eventBusRedisConnection_.pipeline()

    pipeline.rpush(key, ...events.map((event) => JSON.stringify(event)))

    // Set a TTL for the key of the list that is scoped to a group.
    // This will be helpful in preventing stale data from staying in redis for too long
    // in the event the module fails to cleanup events. For long running workflows, setting a much higher
    // TTL or even skipping the TTL would be required.
    // NOTE: expire must run in the same pipeline AFTER rpush, since EXPIRE on a
    // non-existent key is a no-op and rpush is what creates the key.
    pipeline.expire(key, ttl)

    await pipeline.exec()
  }

  private async getGroupedEvents(
    eventGroupId: string
  ): Promise<IORedisEventType[]> {
    return await this.eventBusRedisConnection_
      .lrange(`staging:${eventGroupId}`, 0, -1)
      .then((result) => {
        return result.map((jsonString) => JSON.parse(jsonString))
      })
  }

  async releaseGroupedEvents(eventGroupId: string) {
    const groupedEvents = await this.getGroupedEvents(eventGroupId)

    // Call interceptors before emitting grouped events
    groupedEvents.map((jobData) => {
      this.callInterceptors(
        {
          name: jobData.name,
          data: jobData.data.data,
          metadata: jobData.data.metadata,
        },
        {
          isGrouped: true,
          eventGroupId,
        }
      )
    })

    this.runInProcessSubscribers(
      groupedEvents.map((jobData) => ({
        name: jobData.name,
        data: jobData.data.data,
        metadata: this.withPublishedAtMetadata(
          this.parseEventMetadataDates(jobData.data.metadata)
        ),
      }))
    )

    const eventsWithSubscribers = groupedEvents
      .filter((jobData) => {
        const eventSubscribers =
          this.eventToSubscribersMap.get(jobData.name) || []
        const wildcardSubscribers = this.eventToSubscribersMap.get("*") || []
        return eventSubscribers.length || wildcardSubscribers.length
      })
      .map((jobData) => ({
        ...jobData,
        data: {
          ...jobData.data,
          metadata: this.withPublishedAtMetadata(jobData.data.metadata),
        },
      }))

    if (eventsWithSubscribers.length) {
      await this.addJobs(eventsWithSubscribers)
    }

    await this.clearGroupedEvents(eventGroupId)
  }

  async clearGroupedEvents(
    eventGroupId: string,
    {
      eventNames,
    }: {
      eventNames?: string[]
    } = {}
  ) {
    if (!eventGroupId) {
      return
    }

    if (eventNames?.length) {
      /**
       * If any event names are provided, we keep all events except the ones that match the event
       * names. which allow to partially clear an event group.
       */

      const [eventsToKeep, ttl] = await promiseAll([
        this.eventBusRedisConnection_
          .lrange(`staging:${eventGroupId}`, 0, -1)
          .then((result) => {
            return result
              .map((jsonString) => JSON.parse(jsonString))
              .filter((event) => !eventNames.includes(event.name))
          }),
        this.eventBusRedisConnection_.pttl(`staging:${eventGroupId}`),
      ])

      // Run the rewrite in a transaction so it can't interleave with other writers
      const pipeline = this.eventBusRedisConnection_.multi()

      // Empty the current list
      pipeline.del(`staging:${eventGroupId}`)

      // Add the remaining events to the list, if any.
      // RPUSH with no members is a Redis argument error, so only issue it
      // when there is at least one event left to keep. Push in chunks since
      // spreading a large list into the call arguments overflows the stack.
      for (let i = 0; i < eventsToKeep.length; i += GROUPED_EVENTS_CHUNK_SIZE) {
        pipeline.rpush(
          `staging:${eventGroupId}`,
          ...eventsToKeep
            .slice(i, i + GROUPED_EVENTS_CHUNK_SIZE)
            .map((event) => JSON.stringify(event))
        )
      }

      // Restore the TTL set by groupEvents, which DEL drops
      if (eventsToKeep.length > 0 && ttl > 0) {
        pipeline.pexpire(`staging:${eventGroupId}`, ttl)
      }

      // exec resolves with [err, result] tuples instead of rejecting on a failed command
      const results = await pipeline.exec()
      const failed = results?.find(([err]) => err)
      if (failed) {
        throw failed[0]
      }

      return
    }

    await this.eventBusRedisConnection_.unlink(`staging:${eventGroupId}`)
  }

  /**
   * Handles incoming jobs.
   * @param job The job object
   * @return resolves to the results of the subscriber calls.
   */
  worker_ = async <T>(job: BullJob<T>): Promise<unknown> => {
    const { data, name, opts } = job
    const eventSubscribers = this.eventToSubscribersMap.get(name) || []
    const wildcardSubscribers = this.eventToSubscribersMap.get("*") || []

    const allSubscribers = eventSubscribers.concat(wildcardSubscribers)

    // Pull already completed subscribers from the job data
    const completedSubscribers = job.data.completedSubscriberIds || []

    // Filter out already completed subscribers from the all subscribers
    const subscribersInCurrentAttempt = allSubscribers.filter(
      (subscriber) =>
        subscriber.id && !completedSubscribers.includes(subscriber.id)
    )

    const currentAttempt = job.attemptsMade
    const isRetry = currentAttempt > 1
    const configuredAttempts = job.opts.attempts

    const isFinalAttempt = currentAttempt === configuredAttempts

    if (!opts.internal) {
      if (isRetry) {
        if (isFinalAttempt) {
          this.logger_.info(`Final retry attempt for ${name}`)
        }

        this.logger_.info(
          `Retrying ${name} which has ${eventSubscribers.length} subscribers (${subscribersInCurrentAttempt.length} of them failed)`
        )
      } else {
        const prioirityInfo =
          opts.priority != undefined ? ` (priority: ${opts.priority})` : ""
        this.logger_.info(
          `Processing ${name}${prioirityInfo} which has ${eventSubscribers.length} subscribers`
        )
      }
    }

    const completedSubscribersInCurrentAttempt: string[] = []

    const metadata = this.parseEventMetadataDates(data.metadata)

    const subscribersResult = await Promise.all(
      subscribersInCurrentAttempt.map(async ({ id, subscriber }) => {
        // De-serialize the event data and metadata from a single field into the original format expected by the subscribers
        const event = {
          name,
          data: data.data,
          metadata,
        }

        try {
          return await subscriber(event).then((data) => {
            // For every subscriber that completes successfully, add their id to the list of completed subscribers
            completedSubscribersInCurrentAttempt.push(id)
            return data
          })
        } catch (err) {
          this.logger_?.warn(`An error occurred while processing ${name}:`)
          this.logger_?.warn(err)

          return err
        }
      })
    )

    // If the number of completed subscribers is different from the number of subcribers to process in current attempt, some of them failed
    const didSubscribersFail =
      completedSubscribersInCurrentAttempt.length !==
      subscribersInCurrentAttempt.length

    const isRetriesConfigured = configuredAttempts! > 1

    // Therefore, if retrying is configured, we try again
    const shouldRetry =
      didSubscribersFail && isRetriesConfigured && !isFinalAttempt

    if (shouldRetry) {
      const updatedCompletedSubscribers = [
        ...completedSubscribers,
        ...completedSubscribersInCurrentAttempt,
      ]

      job.data.completedSubscriberIds = updatedCompletedSubscribers

      await job.updateData(job.data)

      const errorMessage = `One or more subscribers of ${name} failed. Retrying...`

      this.logger_.warn(errorMessage)

      throw Error(errorMessage)
    }

    if (didSubscribersFail && !isFinalAttempt) {
      // If retrying is not configured, we log a warning to allow server admins to recover manually
      this.logger_.warn(
        `One or more subscribers of ${name} failed. Retrying is not configured. Use 'attempts' option when emitting events.`
      )
    }

    return subscribersResult
  }
}
