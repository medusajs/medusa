import {
  EventBusTypes,
  EventMetadata,
  InterceptorSubscriber,
  InternalModuleDeclaration,
  Logger,
} from "@medusajs/types"
import { ulid } from "ulid"

export abstract class AbstractEventBusModuleService
  implements EventBusTypes.IEventBusModuleService
{
  protected isWorkerMode: boolean = true

  protected eventToSubscribersMap_: Map<
    string | symbol,
    EventBusTypes.SubscriberDescriptor[]
  > = new Map()

  protected interceptorSubscribers_: Set<InterceptorSubscriber> = new Set()

  /**
   * Subscribers that run in-process on the emitting instance. They are kept
   * out of `eventToSubscribersMap`, so nothing is queued for them.
   */
  protected inProcessSubscribers_: Map<
    string | symbol,
    EventBusTypes.SubscriberDescriptor[]
  > = new Map()

  /**
   * Set by providers that call `runInProcessSubscribers` when they emit and
   * release events. Otherwise an in-process subscriber is stored as a regular one,
   * so it keeps running on providers that don't know about it.
   */
  protected readonly supportsInProcessSubscribers: boolean = false

  public get eventToSubscribersMap(): Map<
    string | symbol,
    EventBusTypes.SubscriberDescriptor[]
  > {
    return this.eventToSubscribersMap_
  }

  protected constructor(
    cradle: Record<string, unknown>,
    moduleOptions = {},
    moduleDeclaration: InternalModuleDeclaration
  ) {
    this.isWorkerMode = moduleDeclaration.worker_mode !== "server"
  }

  abstract emit<T>(
    data: EventBusTypes.Message<T> | EventBusTypes.Message<T>[],
    options: Record<string, unknown>
  ): Promise<void>

  /*
    Grouped events are useful when you have distributed transactions
    where you need to explicitly group, release and clear events upon
    lifecycle events of a transaction.
  */
  // Given a eventGroupId, all the grouped events will be released
  abstract releaseGroupedEvents(eventGroupId: string): Promise<void>

  // Given a eventGroupId, all the grouped events will be cleared unless eventNames are provided
  // If eventNames are provided, only the events that match the eventNames will be cleared from the
  // group
  abstract clearGroupedEvents(
    eventGroupId: string,
    options?: {
      eventNames?: string[]
    }
  ): Promise<void>

  protected storeSubscribers({
    event,
    subscriberId,
    subscriber,
    inProcess = false,
    generatedId = false,
    source,
  }: {
    event: string | symbol
    subscriberId: string
    subscriber: EventBusTypes.Subscriber
    inProcess?: boolean
    generatedId?: boolean
    source?: string
  }) {
    const newSubscriberDescriptor: EventBusTypes.SubscriberDescriptor = {
      subscriber,
      id: subscriberId,
      ...(generatedId ? { generatedId } : {}),
      ...(source ? { source } : {}),
    }

    const subscriberAlreadyExists = [
      this.eventToSubscribersMap_,
      this.inProcessSubscribers_,
    ].some((map) => map.get(event)?.some((sub) => sub.id === subscriberId))

    if (subscriberAlreadyExists) {
      throw Error(`Subscriber with id ${subscriberId} already exists`)
    }

    const target = inProcess
      ? this.inProcessSubscribers_
      : this.eventToSubscribersMap_

    target.set(event, [...(target.get(event) ?? []), newSubscriberDescriptor])
  }

  public subscribe(
    eventName: string | symbol,
    subscriber: EventBusTypes.Subscriber,
    context?: EventBusTypes.SubscriberContext
  ): this {
    if (typeof subscriber !== `function`) {
      throw new Error("Subscriber must be a function")
    }
    /**
     * If context is provided, we use the subscriberId from it
     * otherwise we generate a random using a ulid
     */

    const event = eventName.toString()
    const subscriberId = context?.subscriberId ?? `${event}-${ulid()}`

    ;(subscriber as any).subscriberId = subscriberId

    this.storeSubscribers({
      event,
      subscriberId,
      subscriber,
      inProcess: this.isInProcessSubscription(context),
      generatedId: !context?.subscriberId,
      source: context?.source,
    })

    return this
  }

  /**
   * The subscribers registered on this instance, one entry for all the events
   * of a subscriber.
   */
  listSubscribers(): EventBusTypes.EventSubscriberDTO[] {
    const subscribers = new Map<string, EventBusTypes.EventSubscriberDTO>()

    for (const [map, inProcess] of [
      [this.eventToSubscribersMap_, false],
      [this.inProcessSubscribers_, true],
    ] as const) {
      for (const [event, descriptors] of map) {
        for (const { id, generatedId, source } of descriptors) {
          const key = JSON.stringify([id, source, inProcess])
          const subscriber = subscribers.get(key) ?? {
            id: generatedId ? null : id,
            events: [],
            source: source ?? null,
            in_process: inProcess,
          }
          subscriber.events.push(String(event))
          subscribers.set(key, subscriber)
        }
      }
    }

    return [...subscribers.values()]
  }

  /**
   * Whether `subscribe` stores a subscriber with this context as in-process.
   */
  protected isInProcessSubscription(
    context?: EventBusTypes.SubscriberContext
  ): boolean {
    return !!context?.inProcess && this.supportsInProcessSubscribers
  }

  unsubscribe(
    eventName: string | symbol,
    subscriber: EventBusTypes.Subscriber,
    context?: EventBusTypes.SubscriberContext
  ): this {
    const subscriberId =
      context?.subscriberId ?? (subscriber as any).subscriberId

    // In-process subscribers run in every worker mode, so they are always removed.
    this.removeSubscriber(this.inProcessSubscribers_, eventName, subscriberId)

    if (!this.isWorkerMode) {
      return this
    }

    this.removeSubscriber(this.eventToSubscribersMap_, eventName, subscriberId)

    return this
  }

  private removeSubscriber(
    map: Map<string | symbol, EventBusTypes.SubscriberDescriptor[]>,
    eventName: string | symbol,
    subscriberId: string
  ) {
    const existingSubscribers = map.get(eventName)
    const subIndex =
      existingSubscribers?.findIndex((sub) => sub.id === subscriberId) ?? -1

    if (subIndex !== -1) {
      existingSubscribers!.splice(subIndex, 1)
    }
  }

  /**
   * Runs the in-process subscribers of the given messages on this instance,
   * without waiting for them. Each runs once, and its errors are logged.
   * Providers call it when an event is emitted ungrouped or its group is
   * released, never when it is staged in a group.
   *
   * @param messages - The messages that are being published.
   */
  protected runInProcessSubscribers(
    messages: EventBusTypes.Message<unknown>[]
  ): void {
    if (!this.inProcessSubscribers_.size) {
      return
    }

    const wildcardSubscribers = this.inProcessSubscribers_.get("*") ?? []

    for (const message of messages) {
      const subscribers = [
        ...(this.inProcessSubscribers_.get(message.name) ?? []),
        ...wildcardSubscribers,
      ]

      if (!subscribers.length) {
        continue
      }

      const event = {
        name: message.name,
        data: message.data,
        metadata: message.metadata,
      }

      for (const { subscriber } of subscribers) {
        void Promise.resolve()
          .then(() => subscriber(event))
          .catch((error) => {
            const logger: Pick<Logger, "error"> =
              (this as { logger_?: Logger }).logger_ ?? console
            logger.error(
              `An error occurred in an in-process subscriber of ${message.name}:`
            )
            logger.error(error)
          })
      }
    }
  }

  /**
   * Add an interceptor subscriber that receives all messages before they are emitted
   *
   * @param interceptor - Function that receives messages before emission
   * @returns this for chaining
   */
  public addInterceptor(interceptor: InterceptorSubscriber): this {
    this.interceptorSubscribers_.add(interceptor)
    return this
  }

  /**
   * Remove an interceptor subscriber
   *
   * @param interceptor - Function to remove from interceptors
   * @returns this for chaining
   */
  public removeInterceptor(interceptor: InterceptorSubscriber): this {
    this.interceptorSubscribers_.delete(interceptor)
    return this
  }

  /**
   * Call all interceptor subscribers with the message before emission
   * This should be called by implementations before emitting events
   *
   * @param message - The message to be intercepted
   * @param context - Optional context about the emission
   */
  protected async callInterceptors<T = unknown>(
    message: EventBusTypes.Message<T>,
    context?: { isGrouped?: boolean; eventGroupId?: string }
  ): Promise<void> {
    Array.from(this.interceptorSubscribers_).map(async (interceptor) => {
      try {
        await interceptor(message, context)
      } catch (error) {
        // Log error but don't stop other interceptors or the emission
        console.error("Error in event bus interceptor:", error)
      }
    })
  }

  /**
   * Adds `created_at` to event metadata when an event is emitted.
   */
  protected withCreatedAtMetadata(metadata?: EventMetadata): EventMetadata {
    return {
      ...metadata,
      created_at: new Date(),
    }
  }

  /**
   * Adds `published_at` to event metadata when an event is published to the event bus.
   */
  protected withPublishedAtMetadata(metadata?: EventMetadata): EventMetadata {
    return {
      ...metadata,
      published_at: new Date(),
    }
  }

  /**
   * Parses date metadata fields after JSON serialization.
   */
  protected parseEventMetadataDates(
    metadata?: EventMetadata
  ): EventMetadata | undefined {
    if (!metadata) {
      return metadata
    }

    return {
      ...metadata,
      ...(metadata.created_at != null
        ? {
            created_at: new Date(metadata.created_at),
          }
        : {}),
      ...(metadata.published_at != null
        ? {
            published_at: new Date(metadata.published_at),
          }
        : {}),
    }
  }
}

export * from "./build-event-messages"
export * from "./common-events"
export * from "./message-aggregator"
export * from "./utils"
export * from "./grouping-event-bus"
