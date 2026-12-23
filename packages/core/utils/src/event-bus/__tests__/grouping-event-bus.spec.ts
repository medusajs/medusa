import { EventBusTypes, IEventBusModuleService } from "@medusajs/types"
import { AbstractEventBusModuleService } from ".."
import {
  deliverEvents,
  EventGroupRouter,
  GROUPED_EVENT_BUS_TARGET,
  isDeliveringEvents,
  outsideEventDelivery,
  SET_EVENT_GROUP_ROUTER,
  withEventGrouping,
} from "../grouping-event-bus"

const message = (name: string, eventGroupId?: string) => ({
  name,
  data: {},
  metadata: eventGroupId ? { eventGroupId } : {},
})

describe("withEventGrouping", () => {
  let bus: jest.Mocked<
    Pick<
      IEventBusModuleService,
      "emit" | "releaseGroupedEvents" | "clearGroupedEvents"
    >
  >
  let router: jest.Mocked<EventGroupRouter>
  let wrapped: IEventBusModuleService

  beforeEach(() => {
    bus = {
      emit: jest.fn(),
      releaseGroupedEvents: jest.fn(),
      clearGroupedEvents: jest.fn(),
    }
    router = {
      owns: jest.fn((id) => id === "owned"),
      stage: jest.fn(),
      release: jest.fn(),
      discard: jest.fn(),
    }
    wrapped = withEventGrouping(bus as unknown as IEventBusModuleService)
  })

  const setRouter = (next?: EventGroupRouter) =>
    (wrapped as any)[SET_EVENT_GROUP_ROUTER](next)

  it("passes everything through until a router is set", async () => {
    await wrapped.emit(message("a", "owned"), { delay: 1 } as any)
    await wrapped.releaseGroupedEvents("owned")

    expect(bus.emit).toHaveBeenCalledWith(message("a", "owned"), { delay: 1 })
    expect(bus.releaseGroupedEvents).toHaveBeenCalledWith("owned")
  })

  it("stages messages of owned groups and passes the rest through", async () => {
    setRouter(router)

    await wrapped.emit([
      message("a", "owned"),
      message("b", "other"),
      message("c"),
      message("d", "owned"),
    ])

    expect(router.stage).toHaveBeenCalledTimes(1)
    expect(router.stage).toHaveBeenCalledWith("owned", [
      message("a", "owned"),
      message("d", "owned"),
    ])
    expect(bus.emit).toHaveBeenCalledWith(
      [message("b", "other"), message("c")],
      {}
    )
  })

  it("keeps a single message a single message when passing it through", async () => {
    setRouter(router)

    await wrapped.emit(message("b", "other"))

    expect(bus.emit).toHaveBeenCalledWith(message("b", "other"), {})
  })

  it("does not call the bus when every message is staged", async () => {
    setRouter(router)

    await wrapped.emit(message("a", "owned"))

    expect(bus.emit).not.toHaveBeenCalled()
  })

  it("routes release and clear of owned groups to the router", async () => {
    setRouter(router)

    await wrapped.releaseGroupedEvents("owned")
    await wrapped.clearGroupedEvents("owned", { eventNames: ["a"] })
    await wrapped.releaseGroupedEvents("other")
    await wrapped.clearGroupedEvents("other")

    expect(router.release).toHaveBeenCalledWith("owned")
    expect(router.discard).toHaveBeenCalledWith("owned", { eventNames: ["a"] })
    expect(bus.releaseGroupedEvents).toHaveBeenCalledWith("other")
    expect(bus.clearGroupedEvents).toHaveBeenCalledWith("other", undefined)
  })

  it("keeps the emit options on staged messages", async () => {
    setRouter(router)

    await wrapped.emit(
      [
        message("a", "owned"),
        { ...message("b", "owned"), options: { attempts: 5 } },
      ],
      { attempts: 3, delay: 10, groupedEventsTTL: 60 } as any
    )

    expect(router.stage).toHaveBeenCalledWith("owned", [
      { ...message("a", "owned"), options: { attempts: 3, delay: 10 } },
      { ...message("b", "owned"), options: { attempts: 5, delay: 10 } },
    ])
  })

  it("exposes the wrapped bus", () => {
    expect((wrapped as any)[GROUPED_EVENT_BUS_TARGET]).toBe(bus)
  })

  it("keeps the bus's class and members", () => {
    class Bus {
      emitted: unknown[] = []
      async emit(data: unknown) {
        this.emitted.push(data)
      }
      subscribe() {
        return this
      }
    }
    const instance = new Bus()
    const withClass = withEventGrouping(
      instance as unknown as IEventBusModuleService
    )

    expect(withClass).toBeInstanceOf(Bus)
    expect(withClass.subscribe).toBe(withClass.subscribe)
    expect((withClass as any).emitted).toBe(instance.emitted)
  })

  it("runs the bus's methods on the bus, so private fields work", async () => {
    class PrivateBus {
      #subscribers: string[] = []
      subscribe(name: string) {
        this.#subscribers.push(name)
      }
      subscribers() {
        return this.#subscribers
      }
    }
    const instance = new PrivateBus()
    const withPrivate = withEventGrouping(
      instance as unknown as IEventBusModuleService
    ) as unknown as PrivateBus

    withPrivate.subscribe("a")

    expect(withPrivate.subscribers()).toEqual(["a"])
  })

  it("reads and writes the bus's accessors on the bus", () => {
    class AccessorBus {
      #mode = "a"
      get mode() {
        return this.#mode
      }
      set mode(value: string) {
        this.#mode = value
      }
    }
    const instance = new AccessorBus()
    const withAccessors = withEventGrouping(
      instance as unknown as IEventBusModuleService
    ) as unknown as AccessorBus

    withAccessors.mode = "b"

    expect(withAccessors.mode).toEqual("b")
    expect(instance.mode).toEqual("b")
  })

  it("runs the bus's lifecycle hooks on the bus", async () => {
    class HookedBus {
      started = false
      __hooks = {
        async onApplicationStart(this: HookedBus) {
          this.started = true
        },
      }
    }
    const instance = new HookedBus()
    const withHooks = withEventGrouping(
      instance as unknown as IEventBusModuleService
    ) as unknown as HookedBus

    await withHooks.__hooks.onApplicationStart.bind(withHooks)()

    expect(instance.started).toBe(true)
  })

  it("leaves the bus untouched when a spy replaces a method", async () => {
    const spy = jest.spyOn(wrapped, "releaseGroupedEvents")
    spy.mockRestore()

    expect(Object.keys(bus).sort()).toEqual([
      "clearGroupedEvents",
      "emit",
      "releaseGroupedEvents",
    ])
    await wrapped.releaseGroupedEvents("other")
    expect(bus.releaseGroupedEvents).toHaveBeenCalledWith("other")
  })

  it("goes back to the bus when the router is removed", async () => {
    setRouter(router)
    setRouter(undefined)

    await wrapped.emit(message("a", "owned"))

    expect(router.stage).not.toHaveBeenCalled()
    expect(bus.emit).toHaveBeenCalled()
  })

  it("lets a spy replace emit without calling itself", async () => {
    setRouter(router)
    const spy = jest.spyOn(wrapped, "emit")

    await wrapped.emit(message("b", "other"))

    expect(spy).toHaveBeenCalledTimes(1)
    expect(bus.emit).toHaveBeenCalledWith(message("b", "other"), {})
    spy.mockRestore()
  })
})

describe("event delivery", () => {
  it("marks what the bus runs while emitting or releasing, and nothing after", async () => {
    const seen: boolean[] = []
    const wrapped = withEventGrouping({
      emit: async () => {
        await Promise.resolve().then(() => seen.push(isDeliveringEvents()))
      },
      releaseGroupedEvents: async () => {
        seen.push(isDeliveringEvents())
      },
      clearGroupedEvents: async () => {},
    } as unknown as IEventBusModuleService)

    await wrapped.emit(message("a"))
    await wrapped.releaseGroupedEvents("group")

    expect(seen).toEqual([true, true])
    expect(isDeliveringEvents()).toBe(false)
    await deliverEvents(async () => {
      expect(outsideEventDelivery(() => isDeliveringEvents())).toBe(false)
    })
  })
})

describe("in-process subscribers of grouped events", () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve))

  // Runs in-process subscribers the way the providers do: on ungrouped emits only.
  class InProcessBus extends AbstractEventBusModuleService {
    protected readonly supportsInProcessSubscribers = true
    staged: EventBusTypes.Message<unknown>[] = []

    constructor() {
      super({}, {}, {} as any)
    }

    async emit(
      data: EventBusTypes.Message<unknown> | EventBusTypes.Message<unknown>[]
    ) {
      const messages = Array.isArray(data) ? data : [data]
      this.staged.push(...messages.filter((m) => m.metadata?.eventGroupId))
      this.runInProcessSubscribers(
        messages.filter((m) => !m.metadata?.eventGroupId)
      )
    }

    async releaseGroupedEvents() {}

    async clearGroupedEvents() {}
  }

  // Stages in memory and publishes like the workflows module's outbox: the
  // released messages are emitted ungrouped on the wrapped bus.
  const memoryRouter = (bus: IEventBusModuleService): EventGroupRouter => {
    const groups = new Map<string, EventBusTypes.Message<unknown>[]>()
    return {
      owns: (id) => id === "owned",
      stage: async (id, messages) => {
        groups.set(id, [...(groups.get(id) ?? []), ...messages])
      },
      release: async (id) => {
        const messages = groups.get(id) ?? []
        groups.delete(id)
        await bus[GROUPED_EVENT_BUS_TARGET].emit(
          messages.map(({ metadata, ...message }) => {
            const { eventGroupId, ...rest } = metadata ?? {}
            void eventGroupId
            return { ...message, metadata: rest }
          })
        )
      },
      discard: async (id) => {
        groups.delete(id)
      },
    }
  }

  it("runs them on release, not on staging, and not at all for a discarded group", async () => {
    const bus = new InProcessBus()
    const wrapped = withEventGrouping(bus as IEventBusModuleService)
    ;(wrapped as any)[SET_EVENT_GROUP_ROUTER](memoryRouter(wrapped))

    const seen: { name: string; delivering: boolean }[] = []
    wrapped.subscribe(
      "*",
      async (event) => {
        seen.push({ name: event.name, delivering: isDeliveringEvents() })
      },
      { inProcess: true }
    )

    await wrapped.emit([message("a", "owned"), message("b")])
    await flush()

    expect(seen).toEqual([{ name: "b", delivering: true }])

    await wrapped.releaseGroupedEvents("owned")
    await flush()

    expect(seen).toEqual([
      { name: "b", delivering: true },
      { name: "a", delivering: true },
    ])

    await wrapped.emit(message("c", "owned"))
    await wrapped.clearGroupedEvents("owned")
    await wrapped.releaseGroupedEvents("owned")
    await flush()

    expect(seen.map(({ name }) => name)).toEqual(["b", "a"])
    expect(bus.staged).toEqual([])
  })
})
