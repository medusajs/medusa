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

    const handler = jest.fn()
    await expect(notifier.subscribe(handler)).rejects.toThrow("down")

    expect(subscriber.subscribed.size).toBe(0)
    subscriber.emit("message", "app:events", JSON.stringify({ type: "x" }))
    expect(handler).not.toHaveBeenCalled()
  })

  it("subscribes a channel once for concurrent subscribers", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })
    let finish!: () => void
    subscriber.subscribe.mockImplementation(
      (channel: string) =>
        new Promise<void>((resolve) => {
          finish = () => {
            subscriber.subscribed.add(channel)
            resolve()
          }
        })
    )

    const first = notifier.subscribe(() => undefined, { wake: false })
    const second = notifier.subscribe(() => undefined, { wake: false })
    finish()
    const [leaveFirst, leaveSecond] = await Promise.all([first, second])

    expect(subscriber.subscribe).toHaveBeenCalledTimes(1)
    await leaveFirst()
    expect(subscriber.unsubscribe).not.toHaveBeenCalled()
    await leaveSecond()
    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(1)
    expect(subscriber.subscribed.size).toBe(0)
  })

  it("subscribes again when a subscriber joins right after the last one left", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })
    const received: unknown[] = []

    const leave = await notifier.subscribe(() => undefined, { wake: false })
    const leaving = leave()
    const joining = notifier.subscribe((message) => received.push(message), {
      wake: false,
    })
    await Promise.all([leaving, joining])

    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(1)
    expect(subscriber.subscribe).toHaveBeenCalledTimes(2)
    expect(subscriber.subscribed.has("app:events")).toBe(true)
    subscriber.emit("message", "app:events", JSON.stringify({ type: "x" }))
    expect(received).toEqual([{ type: "x" }])
  })

  it("listens on the connection once, whatever the number of subscribers", async () => {
    const { subscriber, publisher } = fakeRedis()
    const notifier = createRedisNotifier({
      publisher,
      subscriber: subscriber as never,
      channel: "app",
    })
    const handlers = Array.from({ length: 20 }, () => jest.fn())
    for (const handler of handlers) {
      await notifier.subscribe(handler)
    }

    expect(subscriber.listenerCount("message")).toBe(1)
    subscriber.emit("message", "app:events", JSON.stringify({ type: "x" }))
    subscriber.emit("message", "other:events", JSON.stringify({ type: "y" }))
    for (const handler of handlers) {
      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler).toHaveBeenCalledWith({ type: "x" })
    }
  })
})
