import {
  InterceptorSubscriber,
  Message,
  Subscriber,
  SubscriberContext,
} from "./common"

/**
 * An event queued by another event bus, such as a job left in the Redis event
 * bus's queue when a project switches event buses, with the progress it had
 * made.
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
   * The options the event was emitted with, such as `attempts`, `backoff`,
   * `priority` and `jobId`.
   */
  options?: Record<string, unknown>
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

export interface IEventBusModuleService {
  /**
   * This method emits one or more events. Subscribers listening to the event(s) are executed asynchronously.
   *
   * @param data - The details of the events to emit.
   * @param options - Additional options for the event.
   *
   * @example
   * await eventModuleService.emit({
   *   name: "user.created",
   *   data: {
   *     user_id: "user_123"
   *   }
   * })
   */
  emit<T>(
    data: Message<T> | Message<T>[],
    options?: Record<string, unknown>
  ): Promise<void>

  /**
   * This method adds a subscriber to an event. It's mainly used internally to register subscribers.
   *
   * @param eventName - The name of the event to subscribe to.
   * @param subscriber - The subscriber function to execute when the event is emitted.
   * @param context - The context of the subscriber.
   * @returns The instance of the Event Module
   *
   * @example
   * eventModuleService.subscribe("user.created", async (data) => {
   *   console.log("User created", data)
   * })
   */
  subscribe(
    eventName: string | symbol,
    subscriber: Subscriber,
    context?: SubscriberContext
  ): this

  /**
   * This method removes a subscriber from an event. It's mainly used internally to unregister subscribers.
   *
   * @param eventName - The name of the event to unsubscribe from.
   * @param subscriber - The subscriber function to remove.
   * @param context - The context of the subscriber.
   * @returns The instance of the Event Module
   *
   * @example
   * eventModuleService.unsubscribe("user.created", async (data) => {
   *   console.log("User created", data)
   * })
   */
  unsubscribe(
    eventName: string | symbol,
    subscriber: Subscriber,
    context?: SubscriberContext
  ): this

  /**
   * This method emits all events in the specified group. Grouped events are useful when you have distributed transactions
   * where you need to explicitly group, release and clear events upon lifecycle events of a transaction.
   *
   * @param eventGroupId - The ID of the event group.
   *
   * @example
   * await eventModuleService.releaseGroupedEvents("group_123")
   */
  releaseGroupedEvents(eventGroupId: string): Promise<void>
  /**
   * This method removes all events in the specified group. Grouped events are useful when you have distributed transactions
   * where you need to explicitly group, release and clear events upon lifecycle events of a transaction.
   *
   * @param eventGroupId - The ID of the event group.
   * @param options - Additional options for the event.
   * @param options.eventNames - The names of the events to clear. If not provided, The group will
   * be entirely cleared.
   *
   * @example
   * await eventModuleService.clearGroupedEvents("group_123")
   */
  clearGroupedEvents(
    eventGroupId: string,
    options?: {
      eventNames?: string[]
    }
  ): Promise<void>

  /**
   * This method adds an interceptor to the event bus. This means that the interceptor will be
   * called before the event is emitted.
   *
   * @param interceptor - The interceptor to add.
   * @returns The instance of the Event Module
   *
   * @example
   * eventModuleService.addInterceptor((message, context) => {
   *   console.log("Interceptor", message, context)
   * })
   */
  addInterceptor?(interceptor: InterceptorSubscriber): this

  /**
   * This method removes an interceptor from the event bus.
   *
   * @param interceptor - The interceptor to remove.
   * @returns The instance of the Event Module
   *
   * @example
   * eventModuleService.removeInterceptor((message, context) => {
   *   console.log("Interceptor", message, context)
   * })
   */
  removeInterceptor?(interceptor: InterceptorSubscriber): this

  /**
   * This method stores events queued by another event bus, such as the jobs
   * left in the Redis event bus's queue when a project switches event buses.
   * Importing an event already imported, by `sourceId`, inserts nothing while
   * the first import is still stored. Only event buses that can take over
   * another one's queue implement it.
   *
   * @param messages - The events to store.
   * @returns How many events were inserted.
   */
  importMessages?(messages: ImportedEventBusMessage[]): Promise<number>

  /**
   * This method deletes imported events, by `sourceId`, that weren't
   * delivered yet: for events that stayed in their source queue after the
   * import.
   *
   * @param sourceIds - The `sourceId` of each event to delete.
   * @returns How many events were deleted.
   */
  deleteImportedMessages?(sourceIds: string[]): Promise<number>
}
