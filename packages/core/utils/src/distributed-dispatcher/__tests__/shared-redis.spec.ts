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
})
