import { setTimeout as wait } from "timers/promises"
import { createMemoryNotifier } from "../memory"
import { NotifierMessage } from "../notifier"
import { createRedisNotifier } from "../redis"

const wake = (origin: string): NotifierMessage => ({ type: "wake", origin })

describe("memory notifier", () => {
  it("sends one wake immediately and one more for a burst", async () => {
    const notifier = createMemoryNotifier()
    const received: NotifierMessage[] = []
    await notifier.subscribe((message) => received.push(message))

    await notifier.publish(wake("a"))
    await notifier.publish(wake("a"))
    await notifier.publish(wake("a"))
    await wait(20)
    expect(received).toEqual([wake("a")])

    await wait(80)
    expect(received).toEqual([wake("a"), wake("a")])
  })

  it("lets one owner claim a wake and the same owner refresh it", async () => {
    const notifier = createMemoryNotifier()

    expect(await notifier.claimWake!("a", 1_000)).toBe(true)
    expect(await notifier.claimWake!("a", 1_000)).toBe(true)
    expect(await notifier.claimWake!("b", 1_000)).toBe(false)

    await notifier.releaseWake!("a")
    expect(await notifier.claimWake!("b", 1_000)).toBe(true)
  })
})

describe("redis notifier", () => {
  function fakeRedis() {
    type Listener = (channel: string, message: string) => void
    const listeners = new Set<Listener>()
    const subscribed = new Set<string>()
    const published: Array<[string, string]> = []
    const kv = new Map<string, string>()
    const publisher = {
      publish: async (channel: string, message: string) => {
        published.push([channel, message])
        if (!subscribed.has(channel)) {
          return
        }
        for (const listener of listeners) {
          listener(channel, message)
        }
      },
      eval: async (
        script: string,
        _numkeys: number,
        key: string,
        owner: string
      ) => {
        if (script.includes("pexpire")) {
          const current = kv.get(key)
          if (!current || current === owner) {
            kv.set(key, owner)
            return 1
          }
          return 0
        }
        if (kv.get(key) === owner) {
          kv.delete(key)
          return 1
        }
        return 0
      },
    }
    const connectionListeners = new Set<() => void>()
    const subscriber = {
      status: "ready",
      subscribe: async (channel: string) => {
        subscribed.add(channel)
      },
      unsubscribe: async (channel: string) => {
        subscribed.delete(channel)
      },
      on: (event: string, listener: Listener & (() => void)) => {
        if (event === "message") {
          listeners.add(listener)
        } else {
          connectionListeners.add(listener)
        }
      },
      off: (_event: "message", listener: Listener) => {
        listeners.delete(listener)
      },
    }
    // Emits the events ioredis does when the connection changes.
    const setStatus = (status: "ready" | "close" | "end") => {
      subscriber.status = status
      connectionListeners.forEach((listener) => listener())
    }
    return { publisher, subscriber, published, setStatus }
  }

  it("uses a wake channel and an events channel", async () => {
    const redis = fakeRedis()
    const notifier = createRedisNotifier(redis)
    const received: NotifierMessage[] = []
    await notifier.subscribe((message) => received.push(message))

    await notifier.publish(wake("test"))
    await notifier.publish({
      type: "event",
      origin: "test",
      name: "runFinished",
      runId: "r",
      workflowId: "w",
      transactionId: "t",
      status: "succeeded",
    })

    expect(received.map((message) => message.type)).toEqual(["wake", "event"])
    expect(redis.published.map(([channel]) => channel)).toEqual([
      "workflow_engine:wake",
      "workflow_engine:events",
    ])
  })

  it("skips the wake channel when wakes are not requested", async () => {
    const redis = fakeRedis()
    const notifier = createRedisNotifier(redis)
    const received: NotifierMessage[] = []
    await notifier.subscribe((message) => received.push(message), {
      wake: false,
    })

    await notifier.publish(wake("test"))
    await notifier.publish({
      type: "event",
      origin: "test",
      name: "stepWaiting",
      runId: "r",
      workflowId: "w",
      transactionId: "t",
      status: "waiting",
      stepId: "confirm",
    })

    expect(received.map((message) => message.type)).toEqual(["event"])
  })

  it("grants the wake lock to one owner", async () => {
    const redis = fakeRedis()
    const notifier = createRedisNotifier(redis)

    expect(await notifier.claimWake!("a", 100)).toBe(true)
    expect(await notifier.claimWake!("a", 100)).toBe(true)
    expect(await notifier.claimWake!("b", 100)).toBe(false)
    await notifier.releaseWake!("a")
    expect(await notifier.claimWake!("b", 100)).toBe(true)
  })

  it("reports when the subscriber connection drops and comes back", async () => {
    const redis = fakeRedis()
    const notifier = createRedisNotifier(redis)
    const changes: boolean[] = []
    notifier.onConnectionChange!((connected) => changes.push(connected))

    expect(notifier.connected!()).toBe(true)
    redis.setStatus("close")
    redis.setStatus("end")
    expect(notifier.connected!()).toBe(false)
    redis.setStatus("ready")

    expect(changes).toEqual([false, true])
    expect(notifier.connected!()).toBe(true)
  })
})
