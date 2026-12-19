import { EventEmitter } from "node:events"
import { setTimeout as wait } from "timers/promises"
import { acquireRedisNotifier, createMemoryNotifier, WakeMessage } from ".."
import { acquireDispatcherPool } from "../postgres"

const driver = () => ({
  createPgConnection: jest.fn(() => ({ destroy: jest.fn() })),
  stripSslMode: (url: string | undefined) => url,
})

const config = (databaseUrl: string) => ({ projectConfig: { databaseUrl } })

describe("acquireDispatcherPool", () => {
  it("shares one pool per database, whoever asks for it", async () => {
    const pools = driver()
    const engine = acquireDispatcherPool(
      pools,
      config("postgres://localhost:5432/app"),
      undefined,
      { max: 5 }
    )
    const eventBus = acquireDispatcherPool(
      pools,
      config("postgres://user:secret@localhost:5432/app"),
      undefined
    )
    const other = acquireDispatcherPool(
      pools,
      config("postgres://localhost:5432/events"),
      undefined
    )

    expect(eventBus.value).toBe(engine.value)
    expect(other.value).not.toBe(engine.value)
    expect(pools.createPgConnection).toHaveBeenCalledTimes(2)
    // The first caller's size applies.
    expect(pools.createPgConnection).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ pool: expect.objectContaining({ max: 5 }) })
    )

    await engine.release()
    expect(engine.value!.destroy).not.toHaveBeenCalled()
    await eventBus.release()
    expect(engine.value!.destroy).toHaveBeenCalledTimes(1)
    await other.release()
  })

  it("does not share a pool when nothing names the database", async () => {
    const pools = driver()
    const first = acquireDispatcherPool(pools, undefined, undefined)
    expect(first.value).toBeUndefined()
    await first.release()
  })
})

describe("acquireRedisNotifier", () => {
  const connection = () =>
    Object.assign(new EventEmitter(), {
      subscribe: jest.fn(async () => undefined),
      unsubscribe: jest.fn(async () => undefined),
      publish: jest.fn(async () => 1),
      eval: jest.fn(async () => 1),
      disconnect: jest.fn(),
    })

  it("shares one pair of connections per URL and channel", async () => {
    const opened: ReturnType<typeof connection>[] = []
    const connect = jest.fn(() => {
      const client = connection()
      opened.push(client)
      return client as never
    })
    const lost = jest.fn()

    const engine = acquireRedisNotifier({
      url: "redis://a",
      channel: "app",
      connect,
      onConnectionLost: lost,
    })
    const eventBus = acquireRedisNotifier({
      url: "redis://a",
      channel: "app",
      connect,
    })

    expect(eventBus.value).toBe(engine.value)
    expect(connect).toHaveBeenCalledTimes(2)

    // A drop is reported once until the connection is ready again.
    opened[0].emit("error", new Error("down"))
    opened[0].emit("error", new Error("down"))
    expect(lost).toHaveBeenCalledTimes(1)
    opened[0].emit("ready")
    opened[0].emit("error", new Error("down"))
    expect(lost).toHaveBeenCalledTimes(2)

    await engine.release()
    expect(opened[0].disconnect).not.toHaveBeenCalled()
    await eventBus.release()
    expect(opened[0].disconnect).toHaveBeenCalled()
    expect(opened[1].disconnect).toHaveBeenCalled()
  })
})

describe("notifier subscriptions without events", () => {
  it("delivers only wakes", async () => {
    const notifier = createMemoryNotifier<{ type: "event"; origin: string }>()
    const received: Array<WakeMessage | { type: "event" }> = []
    await notifier.subscribe((message) => received.push(message), {
      target: "events",
      events: false,
    })

    await notifier.publish({ type: "event", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", target: "events" })
    await wait(20)

    expect(received).toEqual([{ type: "wake", origin: "a", target: "events" }])
  })
})
