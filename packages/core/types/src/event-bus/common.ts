import { Context } from "../shared-context"

// TODO: Comment temporarely and we will re enable it in the near future #14478
// /**
//  * Configuration options for individual events.
//  */
// export interface EventOptions {
//   /**
//    * Priority level for the event processing.
//    * Lower numbers indicate higher priority.
//    */
//   priority?: number
// }

// /**
//  * Registry for event bus events options types.
//  * Events will be added to this registry to serve as a global configuration for all events
//  * as part of the event bus module service module options.
//  *
//  * Modules augment this interface using declaration merging to register their event configurations.
//  * Custom events can be added via declaration merging in your project.
//  */
// export interface EventBusEventsOptions {}

export type Subscriber<TData = unknown> = (data: Event<TData>) => Promise<void>

export type SubscriberContext = {
  /**
   * The ID of the subscriber. Useful when retrying failed subscribers.
   * A unique ID is generated when it's not provided.
   */
  subscriberId?: string
  /**
   * The application file, or the package, that registers the subscriber. It's
   * only shown to developers.
   */
  source?: string
  /**
   * Whether the subscriber runs in-process on the instance that emits the
   * event, instead of through the event bus's queue. An in-process subscriber
   * runs at most once and is never retried. Its errors are logged and don't
   * fail the emit. A grouped event reaches it when the group is released.
   *
   * Nothing is persisted for an in-process subscriber, so if the process stops
   * or crashes after the emit and before the subscriber finishes, the event is
   * lost for it. Only use it for work that is safe to miss, such as clearing a
   * cache.
   *
   * Providers that don't support in-process subscribers treat it as a regular
   * subscriber.
   */
  inProcess?: boolean
}

export type SubscriberDescriptor = {
  id: string
  subscriber: Subscriber
  /**
   * Whether `id` was generated, because the subscriber was registered
   * without a `subscriberId`. A generated id differs in every process.
   */
  generatedId?: boolean
  source?: string
}

export type EventMetadata = Record<string, unknown> & {
  /**
   * The ID of the event's group. Grouped events are useful when you have distributed transactions
   * where you need to explicitly group, release and clear events upon lifecycle events of a transaction.
   *
   * When set, you must release the grouped events using the Event Module's `releaseGroupedEvents` method to emit the events.
   */
  eventGroupId?: string
  /**
   * The date the event was emitted.
   */
  created_at?: Date
  /**
   * The date the event was published to the event bus. If it's a grouped event, this will be the date the group was released.
   */
  published_at?: Date
}

export type Event<TData = unknown> = {
  /**
   * The event's name.
   *
   * @example
   * user.created
   */
  name: string
  /**
   * Additional meadata to pass with the event.
   */
  metadata?: EventMetadata
  /**
   * The data payload that subscribers receive. For example, the ID or IDs of the created user. (e.g. { id: "123" } or { ids: ["123", "456"] })
   */
  data: TData
}

/**
 * Options for emitted events. Providers read the options they support and
 * ignore the rest, so an option of one provider can be passed to any.
 */
export type EventBusEmitOptions = {
  /**
   * Delivers the events that share this key one at a time, in the order the
   * event bus received them, such as a product's ID to deliver its events in
   * order. Events without a key are delivered in parallel, in no set order.
   *
   * A retrying or delayed event holds back the later events of its key, and
   * an event whose delivery fails for good lets them continue. Events emitted
   * concurrently with the same key can be received in either order. A
   * subscriber that runs past its timeout holds back its key until it
   * returns. A key is a string of 1 to 512 characters. `null` sets no key,
   * also over one passed to `emit`.
   *
   * Only the Postgres event bus supports it. The local and Redis event buses
   * ignore it.
   */
  orderingKey?: string | null
  /**
   * Whether to delete the event once it's delivered, even when the event bus is
   * set to keep delivered events. Set it for events whose data shouldn't be
   * stored longer than needed, such as a password reset token.
   *
   * Only the Postgres event bus keeps delivered events, so others ignore it.
   */
  deleteOnDelivery?: boolean
  [key: string]: unknown
}

/**
 * The details of an event to emit.
 */
export type Message<TData = unknown> = Event<TData> & {
  /**
   * Options for this event, which take precedence over the options passed to
   * `emit`.
   */
  options?: EventBusEmitOptions
}

export type RawMessageFormat<TData = any> = {
  eventName: string
  data: TData
  source: string
  object: string
  action?: string
  context?: Pick<Context, "eventGroupId">
  options?: Record<string, any>
}

export type InterceptorSubscriber<T = unknown> = (
  message: Message<T>,
  context?: { isGrouped?: boolean; eventGroupId?: string }
) => Promise<void> | void
