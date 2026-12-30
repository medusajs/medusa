import type { EventBusTypes, IEventBusModuleService } from "@medusajs/types"
import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Takes over grouped events for the groups it owns, for example the event
 * group of a running workflow.
 */
export interface EventGroupRouter {
  owns(eventGroupId: string): boolean
  stage(
    eventGroupId: string,
    messages: EventBusTypes.Message<unknown>[]
  ): Promise<void>
  release(eventGroupId: string): Promise<void>
  discard(
    eventGroupId: string,
    options?: { eventNames?: string[] }
  ): Promise<void>
}

export const SET_EVENT_GROUP_ROUTER = Symbol.for(
  "medusa.eventBus.setGroupRouter"
)

/**
 * The bus `withEventGrouping` wraps. Releasing or clearing a group on it
 * touches only the events it grouped itself, never those a router staged.
 */
export const GROUPED_EVENT_BUS_TARGET = Symbol.for("medusa.eventBus.target")

const eventDelivery = new AsyncLocalStorage<boolean>()

/**
 * Runs `fn` as a delivery of events: subscribers the bus calls from it, such
 * as the local event bus's, run inside it too.
 */
export function deliverEvents<T>(fn: () => T): T {
  return eventDelivery.run(true, fn)
}

/**
 * Whether the caller runs inside a delivery of events. A workflow step that
 * emits events stays the caller of the subscribers they reach, so the workflow
 * engine uses this to tell a subscriber from the step's own code.
 */
export function isDeliveringEvents(): boolean {
  return eventDelivery.getStore() === true
}

/**
 * Runs `fn` outside any delivery of events.
 */
export function outsideEventDelivery<T>(fn: () => T): T {
  return eventDelivery.run(false, fn)
}

// Options that only apply to staging on the wrapped bus.
const STAGING_OPTIONS = ["groupedEventsTTL"]

/**
 * Wraps an event bus so that a group router can take over grouped events. Until
 * a router is set, and for groups it does not own, everything goes to the
 * wrapped bus unchanged.
 *
 * The wrapper inherits from the bus, so `instanceof` keeps working, and its
 * own methods can be replaced (e.g. by a test spy) without touching the bus.
 */
export function withEventGrouping<T extends IEventBusModuleService>(bus: T): T {
  let router: EventGroupRouter | undefined
  const wrapper = Object.create(bus) as T

  wrapper.emit = async (
    data: EventBusTypes.Message<unknown> | EventBusTypes.Message<unknown>[],
    options: Record<string, unknown> = {}
  ) => {
    if (!router) {
      return deliverEvents(() => bus.emit(data as any, options))
    }

    const messages = Array.isArray(data) ? data : [data]
    const staged = new Map<string, EventBusTypes.Message<unknown>[]>()
    const passThrough: EventBusTypes.Message<unknown>[] = []

    for (const message of messages) {
      const eventGroupId = message?.metadata?.eventGroupId
      if (eventGroupId && router.owns(eventGroupId)) {
        const group = staged.get(eventGroupId)
        if (group) {
          group.push(message)
        } else {
          staged.set(eventGroupId, [message])
        }
      } else {
        passThrough.push(message)
      }
    }

    // The router's API takes no emit options, so they are kept on each
    // message, where the bus reads them when the group is published.
    const messageOptions = Object.fromEntries(
      Object.entries(options).filter(([key]) => !STAGING_OPTIONS.includes(key))
    )
    const withOptions = (message: EventBusTypes.Message<unknown>) =>
      Object.keys(messageOptions).length
        ? { ...message, options: { ...messageOptions, ...message.options } }
        : message

    for (const [eventGroupId, groupMessages] of staged) {
      await router.stage(eventGroupId, groupMessages.map(withOptions))
    }
    if (passThrough.length) {
      await deliverEvents(() =>
        bus.emit(
          (Array.isArray(data) ? passThrough : passThrough[0]) as any,
          options
        )
      )
    }
  }

  wrapper.releaseGroupedEvents = (eventGroupId: string) =>
    deliverEvents(() =>
      router?.owns(eventGroupId)
        ? router.release(eventGroupId)
        : bus.releaseGroupedEvents(eventGroupId)
    )

  wrapper.clearGroupedEvents = (
    eventGroupId: string,
    options?: { eventNames?: string[] }
  ) =>
    router?.owns(eventGroupId)
      ? router.discard(eventGroupId, options)
      : bus.clearGroupedEvents(eventGroupId, options)

  // Inherited methods, accessors and lifecycle hooks run on the bus itself, so
  // providers using `#private` fields or `this` keep working through the
  // wrapper.
  for (
    let proto = Object.getPrototypeOf(bus);
    proto && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto)
  ) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (
        key === "constructor" ||
        Object.prototype.hasOwnProperty.call(wrapper, key)
      ) {
        continue
      }
      const descriptor = Object.getOwnPropertyDescriptor(proto, key)!
      if (descriptor.get || descriptor.set) {
        Object.defineProperty(wrapper, key, {
          configurable: true,
          enumerable: descriptor.enumerable,
          get: descriptor.get && (() => (bus as any)[key]),
          set:
            descriptor.set &&
            ((value: unknown) => {
              ;(bus as any)[key] = value
            }),
        })
        continue
      }
      const value = (bus as any)[key]
      if (typeof value === "function") {
        ;(wrapper as any)[key] = value.bind(bus)
      }
    }
  }

  const hooks = (bus as any).__hooks
  if (
    hooks &&
    typeof hooks === "object" &&
    !Object.prototype.hasOwnProperty.call(wrapper, "__hooks")
  ) {
    ;(wrapper as any).__hooks = Object.fromEntries(
      Object.entries(hooks).map(([name, hook]) => [
        name,
        typeof hook === "function" ? hook.bind(bus) : hook,
      ])
    )
  }

  Object.defineProperties(wrapper, {
    [SET_EVENT_GROUP_ROUTER]: {
      value: (next: EventGroupRouter | undefined) => {
        router = next
      },
    },
    [GROUPED_EVENT_BUS_TARGET]: { value: bus },
  })

  return wrapper
}
