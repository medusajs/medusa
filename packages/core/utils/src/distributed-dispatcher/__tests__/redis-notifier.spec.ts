import { EventEmitter } from "node:events"
import { createRedisNotifier } from ".."

function fakeRedis() {
  const subscriber = Object.assign(new EventEmitter(), {
    subscribed: new Set<string>(),
    subscribe: jest.fn(async (channel: string) => {
      subscriber.subscribed.add(channel)
    }),
    unsubscribe: jest.fn(async (channel: string) => {
      subscriber.subscribed.delete(channel)
    }),
  })
  const publisher = {
    publish: jest.fn(async () => 1),
    eval: jest.fn(async () => 1),
  }
  return { subscriber, publisher }
}

describe("redis notifier sharing", () => {
  it("keeps a channel subscribed until its last subscriber leaves", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })

    const first = await notifier.subscribe(() => undefined)
    const second = await notifier.subscribe(() => undefined, {
      target: "events",
    })
    expect([...subscriber.subscribed].sort()).toEqual([
      "app:events",
      "app:wake",
      "app:wake:events",
    ])
    expect(subscriber.subscribe).toHaveBeenCalledTimes(3)

    await first()
    expect([...subscriber.subscribed].sort()).toEqual([
      "app:events",
      "app:wake:events",
    ])
    await second()
    expect(subscriber.subscribed.size).toBe(0)
  })

  it("claims and publishes a named target's wakes on its own keys", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })

    await notifier.publish({ type: "wake", origin: "a", target: "events" })
    await notifier.claimWake("a", 1_000, "events")
    await notifier.claimWake("a", 1_000)

    expect(publisher.publish).toHaveBeenCalledWith(
      "app:wake:events",
      JSON.stringify({ type: "wake", origin: "a", target: "events" })
    )
    expect(publisher.eval.mock.calls.map((call: unknown[]) => call[2])).toEqual(
      ["app:wake-lock:events", "app:wake-lock"]
    )
  })

  it("undoes a subscription that failed part way", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })
    subscriber.subscribe.mockImplementation(async (channel: string) => {
      if (channel === "app:wake") {
        throw new Error("down")
      }
      subscriber.subscribed.add(channel)
    })

    await expect(notifier.subscribe(() => undefined)).rejects.toThrow("down")

    expect(subscriber.subscribed.size).toBe(0)
    expect(subscriber.listenerCount("message")).toBe(0)
  })
})
