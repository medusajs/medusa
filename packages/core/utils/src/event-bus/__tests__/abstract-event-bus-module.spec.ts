import { EventBusTypes } from "@medusajs/types"
import { AbstractEventBusModuleService } from ".."

class MockEventBusModuleService extends AbstractEventBusModuleService {
  constructor() {
    super({}, {}, {} as any)
  }

  async emit<T>(
    data: EventBusTypes.Message<T> | EventBusTypes.Message<T>[],
    options: Record<string, unknown>
  ): Promise<void> {
    return Promise.resolve()
  }

  async releaseGroupedEvents(eventGroupId: string): Promise<void> {
    return Promise.resolve()
  }

  async clearGroupedEvents(eventGroupId: string): Promise<void> {
    return Promise.resolve()
  }

  public testWithCreatedAtMetadata(metadata?: EventBusTypes.EventMetadata) {
    return this.withCreatedAtMetadata(metadata)
  }

  public testWithPublishedAtMetadata(metadata?: EventBusTypes.EventMetadata) {
    return this.withPublishedAtMetadata(metadata)
  }

  public testParseEventMetadataDates(metadata?: EventBusTypes.EventMetadata) {
    return this.parseEventMetadataDates(metadata)
  }
}

class MockInlineEventBusModuleService extends MockEventBusModuleService {
  protected readonly supportsInlineSubscribers = true
  logger_ = { error: jest.fn() }

  get inlineSubscribers() {
    return this.inlineSubscribers_
  }

  public testRunInlineSubscribers(messages: EventBusTypes.Message<unknown>[]) {
    return this.runInlineSubscribers(messages)
  }
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("AbstractEventBusModuleService", () => {
  it("should be able to subscribe to an event", () => {
    const eventBus = new MockEventBusModuleService()
    const subscriber = jest.fn()
    eventBus.subscribe("test", subscriber)
    expect(eventBus.eventToSubscribersMap.get("test")).toEqual([
      { id: (subscriber as any).subscriberId, subscriber },
    ])
  })

  it("should throw an error if a subscriber with the same id is already subscribed to an event", () => {
    const eventBus = new MockEventBusModuleService()
    const subscriber = jest.fn()
    const subscriberId = "test"
    eventBus.subscribe("test", subscriber, { subscriberId })
    expect(() =>
      eventBus.subscribe("test", subscriber, { subscriberId })
    ).toThrow()
  })

  it("should be able to unsubscribe from an event", () => {
    const eventBus = new MockEventBusModuleService()
    const subscriber = jest.fn()
    eventBus.subscribe("test", subscriber)
    eventBus.unsubscribe("test", subscriber)
    expect(eventBus.eventToSubscribersMap.get("test")).toEqual([])
  })

  describe("inline subscribers", () => {
    it("keeps inline subscribers out of eventToSubscribersMap", () => {
      const eventBus = new MockInlineEventBusModuleService()
      const subscriber = jest.fn()
      eventBus.subscribe("*", subscriber, { inline: true })

      expect(eventBus.eventToSubscribersMap.get("*")).toBeUndefined()
      expect(eventBus.inlineSubscribers.get("*")).toEqual([
        { id: (subscriber as any).subscriberId, subscriber },
      ])
    })

    it("stores them as regular subscribers when the provider doesn't support them", () => {
      const eventBus = new MockEventBusModuleService()
      const subscriber = jest.fn()
      eventBus.subscribe("*", subscriber, { inline: true })

      expect(eventBus.eventToSubscribersMap.get("*")).toEqual([
        { id: (subscriber as any).subscriberId, subscriber },
      ])
    })

    it("rejects an id already used by a regular subscriber", () => {
      const eventBus = new MockInlineEventBusModuleService()
      eventBus.subscribe("test", jest.fn(), { subscriberId: "sub" })

      expect(() =>
        eventBus.subscribe("test", jest.fn(), {
          subscriberId: "sub",
          inline: true,
        })
      ).toThrow("Subscriber with id sub already exists")
    })

    it("runs matching and wildcard inline subscribers once per message", async () => {
      const eventBus = new MockInlineEventBusModuleService()
      const named = jest.fn().mockResolvedValue(undefined)
      const wildcard = jest.fn().mockResolvedValue(undefined)
      const other = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("a", named, { inline: true })
      eventBus.subscribe("*", wildcard, { inline: true })
      eventBus.subscribe("b", other, { inline: true })

      eventBus.testRunInlineSubscribers([
        { name: "a", data: { id: 1 }, metadata: { source: "test" } },
      ])
      await flush()

      expect(named).toHaveBeenCalledTimes(1)
      expect(named).toHaveBeenCalledWith({
        name: "a",
        data: { id: 1 },
        metadata: { source: "test" },
      })
      expect(wildcard).toHaveBeenCalledTimes(1)
      expect(other).not.toHaveBeenCalled()
    })

    it("logs a failing inline subscriber and still runs the others", async () => {
      const eventBus = new MockInlineEventBusModuleService()
      const failing = jest.fn(() => {
        throw new Error("boom")
      })
      const other = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("a", failing as any, { inline: true })
      eventBus.subscribe("a", other, { inline: true })

      expect(() =>
        eventBus.testRunInlineSubscribers([{ name: "a", data: {} }])
      ).not.toThrow()
      await flush()

      expect(other).toHaveBeenCalledTimes(1)
      expect(eventBus.logger_.error).toHaveBeenCalledWith(
        "An error occurred in an inline subscriber of a:"
      )
      expect(eventBus.logger_.error).toHaveBeenCalledWith(new Error("boom"))
    })

    it("removes inline subscribers on unsubscribe, in every worker mode", async () => {
      const eventBus = new MockInlineEventBusModuleService()
      ;(eventBus as any).isWorkerMode = false
      const subscriber = jest.fn()
      eventBus.subscribe("a", subscriber, { inline: true })
      eventBus.unsubscribe("a", subscriber)

      eventBus.testRunInlineSubscribers([{ name: "a", data: {} }])
      await flush()

      expect(subscriber).not.toHaveBeenCalled()
    })
  })

  describe("event metadata timestamps", () => {
    it("should add created_at to metadata", () => {
      jest.useFakeTimers()
      jest.setSystemTime(new Date("2026-06-20T10:00:00.000Z"))

      const eventBus = new MockEventBusModuleService()
      const metadata = eventBus.testWithCreatedAtMetadata({
        source: "test",
      })

      expect(metadata).toEqual({
        source: "test",
        created_at: new Date("2026-06-20T10:00:00.000Z"),
      })
      expect(metadata.published_at).toBeUndefined()

      jest.useRealTimers()
    })

    it("should add published_at to metadata", () => {
      jest.useFakeTimers()
      jest.setSystemTime(new Date("2026-06-20T11:00:00.000Z"))

      const eventBus = new MockEventBusModuleService()
      const metadata = eventBus.testWithPublishedAtMetadata({
        created_at: new Date("2026-06-20T10:00:00.000Z"),
      })

      expect(metadata.created_at).toEqual(new Date("2026-06-20T10:00:00.000Z"))
      expect(metadata.published_at).toEqual(
        new Date("2026-06-20T11:00:00.000Z")
      )

      jest.useRealTimers()
    })

    it("should parse serialized metadata dates", () => {
      const eventBus = new MockEventBusModuleService()
      const metadata = eventBus.testParseEventMetadataDates({
        created_at: "2026-06-20T10:00:00.000Z" as unknown as Date,
        published_at: "2026-06-20T11:00:00.000Z" as unknown as Date,
      })

      expect(metadata?.created_at).toEqual(new Date("2026-06-20T10:00:00.000Z"))
      expect(metadata?.published_at).toEqual(
        new Date("2026-06-20T11:00:00.000Z")
      )
    })
  })
})
