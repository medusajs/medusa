import {
  Event,
  EventBusTypes,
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

type InjectedDependencies = {
  logger: Logger
  eventBusRedisConnection: Redis
  eventBusRedisQueueName: string
  eventBusRedisQueueOptions: Omit<QueueOptions, "connection">
  eventBusRedisWorkerOptions: Omit<WorkerOptions, "connection">
  eventBusRedisJobOptions: EmitOptions
  [Modules.EVENT_BUS]?: IEventBusModuleService
}

type SubscribersMap = Map<string | symbol, EventBusTypes.SubscriberDescriptor[]>

type IORedisEventType<T = unknown> = {
  name: string
  data: Omit<Event<T>, "name"> // See comment in `buildEvents` method
  opts: BulkJobOptions & LegacyJobOptions & Pick<Options, "orderingKey">
}

const GROUPED_EVENTS_CHUNK_SIZE = 1000
const DRAIN_REPORT_INTERVAL_MS = 60_000
const DEFAULT_DRAIN_DURATION_MS = 10 * 60_000
const NO_SUBSCRIBERS: SubscribersMap = new Map()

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
  private warnedOrderingKey_ = false
  // TODO: Comment temporarely and we will re enable it in the near future #14478
  // private readonly eventOptions_: EventBusEventsOptions

  protected queue_: Queue
  protected bullWorker_: Worker
  protected readonly supportsInProcessSubscribers = true
  protected readonly drainOnly_: boolean
  protected readonly drainDurationMs_: number
  protected readonly dependencies_: InjectedDependencies
  // In drain mode, the subscribers of the application's event bus.
  protected drainSubscribers_?: SubscribersMap
  protected drainReport_?: NodeJS.Timeout
  protected drainEnd_?: NodeJS.Timeout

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
    this.drainOnly_ = !!moduleOptions.drainOnly
    const durationMs =
      typeof moduleOptions.drainOnly === "object"
        ? moduleOptions.drainOnly.durationMs
        : undefined
    this.drainDurationMs_ =
      typeof durationMs === "number" && durationMs > 0
        ? durationMs
        : DEFAULT_DRAIN_DURATION_MS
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

    // Register our worker to handle emit calls
    if (this.isWorkerMode) {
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
      if (!this.bullWorker_) {
        return
      }
      if (this.drainOnly_ && !this.startDraining()) {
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
      await this.queue_.close()
      // eslint-disable-next-line max-len
      this.eventBusRedisConnection_.disconnect()
    },
    onApplicationPrepareShutdown: async () => {
      clearTimeout(this.drainReport_)
      clearTimeout(this.drainEnd_)
      await this.bullWorker_?.close()
    },
  }

  /**
   * In drain mode, the worker delivers the jobs left in the queue with the
   * subscribers of the application's event bus, since nothing subscribes to
   * this module.
   */
  public override get eventToSubscribersMap(): SubscribersMap {
    return this.drainOnly_
      ? (this.drainSubscribers_ ?? NO_SUBSCRIBERS)
      : super.eventToSubscribersMap
  }

  protected startDraining(): boolean {
    const eventBus = this.dependencies_[Modules.EVENT_BUS] as
      Partial<AbstractEventBusModuleService> | undefined
    const subscribers = eventBus?.eventToSubscribersMap
    if ((eventBus as unknown) === this || !(subscribers instanceof Map)) {
      this.logger_.warn(
        `The Redis event bus can't drain its queue: the application's event bus doesn't expose its subscribers. Register the Redis event bus in drain mode next to another event bus, such as @medusajs/medusa/event-bus-postgres.`
      )
      return false
    }
    this.drainSubscribers_ = subscribers
    void this.reportDrain()
    this.drainEnd_ = setTimeout(
      () => void this.stopDraining(),
      this.drainDurationMs_
    )
    this.drainEnd_.unref()
    return true
  }

  /**
   * Closes the worker once the drain's window ends, waiting for the jobs it's
   * running. Jobs still queued stay in Redis.
   */
  protected async stopDraining() {
    clearTimeout(this.drainReport_)
    try {
      await this.bullWorker_.close()
    } catch (error) {
      this.logger_.warn(
        `Couldn't stop the Redis event bus worker: ${(error as Error).message}`
      )
    }
    const left = await this.countQueued()
    const minutes = Math.max(1, Math.round(this.drainDurationMs_ / 60_000))
    const after = `after ${minutes} minute${minutes === 1 ? "" : "s"}`
    if (left?.total) {
      this.logger_.warn(
        `The Redis event bus stopped draining its queue ${after}, with ${left.total} events left (${left.waiting} waiting, ${left.delayed} delayed). They stay in Redis.`
      )
    } else {
      this.logger_.info(
        `The Redis event bus stopped draining its queue ${after}${
          left ? ", with every event delivered" : ""
        }.`
      )
    }
  }

  protected async countQueued() {
    try {
      const counts = await this.queue_.getJobCounts(
        "wait",
        "prioritized",
        "delayed",
        "active"
      )
      return {
        waiting: counts.wait + counts.prioritized,
        delayed: counts.delayed,
        active: counts.active,
        total: Object.values(counts).reduce((sum, n) => sum + n, 0),
      }
    } catch (error) {
      this.logger_.warn(
        `Couldn't count the events left in the Redis event bus queue: ${
          (error as Error).message
        }`
      )
      return undefined
    }
  }

  /**
   * Logs what's left in the queue every minute while jobs are left, and once
   * when it's empty.
   */
  protected async reportDrain(wasEmpty = false) {
    const left = await this.countQueued()
    if (left?.total) {
      this.logger_.info(
        `The Redis event bus has ${left.total} events left to deliver (${left.waiting} waiting, ${left.delayed} delayed, ${left.active} active).`
      )
    } else if (left && !wasEmpty) {
      this.logger_.info(
        `The Redis event bus delivered every event in its queue.`
      )
    }
    this.drainReport_ = setTimeout(
      () => void this.reportDrain(left ? !left.total : wasEmpty),
      DRAIN_REPORT_INTERVAL_MS
    )
    this.drainReport_.unref()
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
      // `orderingKey` only orders deliveries on the Postgres event bus.
      const { debounce, orderingKey, ...jobOpts } = opts
      if (orderingKey && !this.warnedOrderingKey_) {
        this.warnedOrderingKey_ = true
        this.logger_.warn(
          'The Redis event bus ignores "orderingKey": events of a key are not delivered in order. Only the Postgres event bus orders them.'
        )
      }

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
