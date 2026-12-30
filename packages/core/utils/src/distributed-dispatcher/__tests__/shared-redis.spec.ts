import { EventEmitter } from "node:events"
import { acquireRedisNotifier } from ".."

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

    const first = acquireRedisNotifier({
      url: "redis://a",
      channel: "app",
      connect,
      onConnectionLost: lost,
    })
    const second = acquireRedisNotifier({
      url: "redis://a",
      channel: "app",
      connect,
    })
    const other = acquireRedisNotifier({
      url: "redis://a",
      channel: "other",
      connect,
    })

    expect(second.value).toBe(first.value)
    expect(other.value).not.toBe(first.value)
    expect(connect).toHaveBeenCalledTimes(4)

    // A drop is reported once until the connection is ready again.
    opened[0].emit("error", new Error("down"))
    opened[0].emit("error", new Error("down"))
    expect(lost).toHaveBeenCalledTimes(1)
    opened[0].emit("ready")
    opened[0].emit("error", new Error("down"))
    expect(lost).toHaveBeenCalledTimes(2)

    await first.release()
    expect(opened[0].disconnect).not.toHaveBeenCalled()
    await second.release()
    expect(opened[0].disconnect).toHaveBeenCalled()
    expect(opened[1].disconnect).toHaveBeenCalled()
    await other.release()
  })

  it("sends the wake held back to be coalesced before it closes", async () => {
    const opened: ReturnType<typeof connection>[] = []
    const { value, release } = acquireRedisNotifier({
      url: "redis://flush",
      channel: "app",
      connect: () => {
        const client = connection()
        opened.push(client)
        return client as never
      },
    })
    await value.publish({ type: "wake", origin: "a" })
    await value.publish({ type: "wake", origin: "b" })
    const [publisher] = opened
    expect(publisher.publish).toHaveBeenCalledTimes(1)

    await release()

    expect(publisher.publish).toHaveBeenCalledTimes(2)
    expect(publisher.publish.mock.invocationCallOrder[1]).toBeLessThan(
      publisher.disconnect.mock.invocationCallOrder[0]
    )
  })

  it("reports a lost connection to every caller until it releases", async () => {
    const opened: ReturnType<typeof connection>[] = []
    const connect = () => {
      const client = connection()
      opened.push(client)
      return client as never
    }
    const firstLost = jest.fn()
    const secondLost = jest.fn()
    const first = acquireRedisNotifier({
      url: "redis://b",
      channel: "app",
      connect,
      onConnectionLost: firstLost,
    })
    const second = acquireRedisNotifier({
      url: "redis://b",
      channel: "app",
      connect,
      onConnectionLost: secondLost,
    })

    opened[0].emit("error", new Error("down"))
    expect(firstLost).toHaveBeenCalledTimes(1)
    expect(secondLost).toHaveBeenCalledTimes(1)

    await first.release()
    opened[0].emit("ready")
    opened[0].emit("error", new Error("down"))
    expect(firstLost).toHaveBeenCalledTimes(1)
    expect(secondLost).toHaveBeenCalledTimes(2)
    await second.release()
  })

  it("keeps delivering to one caller after another releases", async () => {
    const opened: ReturnType<typeof connection>[] = []
    const connect = () => {
      const client = connection()
      opened.push(client)
      return client as never
    }
    const first = acquireRedisNotifier<{ type: "event" }>({
      url: "redis://c",
      channel: "app",
      connect,
    })
    const second = acquireRedisNotifier<{ type: "event" }>({
      url: "redis://c",
      channel: "app",
      connect,
    })
    const firstHandler = jest.fn()
    const secondHandler = jest.fn()
    const leaveFirst = await first.value.subscribe(firstHandler)
    await second.value.subscribe(secondHandler)

    await leaveFirst()
    await first.release()
    const subscriber = opened[1]
    subscriber.emit("message", "app:events", JSON.stringify({ type: "event" }))

    expect(firstHandler).not.toHaveBeenCalled()
    expect(secondHandler).toHaveBeenCalledWith({ type: "event" })
    expect(subscriber.disconnect).not.toHaveBeenCalled()
    await second.release()
  })
})
