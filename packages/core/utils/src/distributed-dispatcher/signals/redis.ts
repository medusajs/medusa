import { Notifier, NotifierSubscribeOptions, WakeMessage } from "./notifier"
import { createWakeWindows } from "./wake-window"

type RedisPublisher = {
  publish(channel: string, message: string): Promise<unknown>
  eval(
    script: string,
    numkeys: number,
    key: string,
    owner: string,
    ttl: string
  ): Promise<unknown>
}

type RedisSubscriber = {
  subscribe(channel: string): Promise<unknown>
  unsubscribe(channel: string): Promise<unknown>
  on(
    event: "message",
    listener: (channel: string, message: string) => void
  ): unknown
  /**
   * The connection's state, as ioredis reports it: "ready" when connected.
   * Without it the notifier counts as connected.
   */
  status?: string
  on(event: "ready" | "close" | "end", listener: () => void): unknown
}

const CLAIM_WAKE = `
local current = redis.call("get", KEYS[1])
if not current then
  redis.call("set", KEYS[1], ARGV[1], "PX", ARGV[2])
  return 1
end
if current == ARGV[1] then
  redis.call("pexpire", KEYS[1], ARGV[2])
  return 1
end
return 0
`

const RELEASE_WAKE = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`

/**
 * Redis pub/sub. Works behind any connection pooler. Redis holds no queue
 * state: the wake lock only stops every worker from claiming at once, and
 * losing Redis means falling back to polling.
 *
 * `channel` is a prefix. Wakes of the default target go to `<channel>:wake`
 * and are claimed with `<channel>:wake-lock`, those of a named target to
 * `<channel>:wake:<target>` and `<channel>:wake-lock:<target>`. Events go to
 * `<channel>:events`. Several subscribers can share one notifier, and so its
 * Redis connections: a channel is unsubscribed when its last subscriber
 * leaves.
 */
export function createRedisNotifier<
  Event extends { type: string } = never,
>(options: {
  publisher: RedisPublisher
  subscriber: RedisSubscriber
  channel: string
}): Notifier<Event> {
  const prefix = options.channel
  const wakeChannel = (target?: string) =>
    target === undefined ? `${prefix}:wake` : `${prefix}:wake:${target}`
  const eventsChannel = `${prefix}:events`
  const wakeLock = (target?: string) =>
    target === undefined
      ? `${prefix}:wake-lock`
      : `${prefix}:wake-lock:${target}`
  const wakes = createWakeWindows((message) =>
    options.publisher.publish(
      wakeChannel(message.target),
      JSON.stringify(message)
    )
  )
  // Subscribers of each channel, and the subscription they wait for.
  const channels = new Map<string, { count: number; ready: Promise<unknown> }>()
  const subscribeChannel = async (channel: string) => {
    let entry = channels.get(channel)
    if (!entry) {
      const ready = options.subscriber.subscribe(channel)
      entry = { count: 0, ready }
      channels.set(channel, entry)
      ready.catch(() => {
        if (channels.get(channel) === entry) {
          channels.delete(channel)
        }
      })
    }
    entry.count++
    await entry.ready
  }
  const unsubscribeChannel = async (channel: string) => {
    const entry = channels.get(channel)
    if (!entry || --entry.count > 0) {
      return
    }
    channels.delete(channel)
    await options.subscriber.unsubscribe(channel)
  }

  // One listener on the connection, whatever the number of subscribers.
  const handlers = new Map<string, Set<(message: string) => void>>()
  options.subscriber.on("message", (channel, message) => {
    for (const handle of handlers.get(channel) ?? []) {
      handle(message)
    }
  })
  const addHandler = (channel: string, handle: (message: string) => void) => {
    const set = handlers.get(channel)
    if (set) {
      set.add(handle)
    } else {
      handlers.set(channel, new Set([handle]))
    }
  }
  const removeHandler = (
    channel: string,
    handle: (message: string) => void
  ) => {
    const set = handlers.get(channel)
    set?.delete(handle)
    if (set?.size === 0) {
      handlers.delete(channel)
    }
  }

  // Messages are received on the subscriber's connection, and ioredis
  // subscribes it to its channels again when it reconnects.
  const connected = () =>
    options.subscriber.status === undefined ||
    options.subscriber.status === "ready"
  const connectionListeners = new Set<(connected: boolean) => void>()
  let wasConnected = connected()
  const checkConnection = () => {
    const now = connected()
    if (now === wasConnected) {
      return
    }
    wasConnected = now
    for (const listener of connectionListeners) {
      listener(now)
    }
  }
  options.subscriber.on("ready", checkConnection)
  options.subscriber.on("close", checkConnection)
  options.subscriber.on("end", checkConnection)

  return {
    connected,
    onConnectionChange(listener) {
      connectionListeners.add(listener)
      return () => {
        connectionListeners.delete(listener)
      }
    },
    flush: () => wakes.flush(),
    async publish(message) {
      if (message.type === "wake") {
        await wakes.send(message as WakeMessage)
        return
      }
      await options.publisher.publish(eventsChannel, JSON.stringify(message))
    },
    async subscribe(handler, subscribeOptions?: NotifierSubscribeOptions) {
      const subscribed =
        subscribeOptions?.events === false ? [] : [eventsChannel]
      if (subscribeOptions?.wake !== false) {
        subscribed.push(wakeChannel(subscribeOptions?.target))
      }
      const handle = (message: string) => {
        try {
          handler(JSON.parse(message))
        } catch {
          // A malformed message is dropped.
        }
      }
      const leave = async (joined: string[]) => {
        for (const channel of subscribed) {
          removeHandler(channel, handle)
        }
        for (const channel of joined) {
          await unsubscribeChannel(channel)
        }
      }
      for (const channel of subscribed) {
        addHandler(channel, handle)
      }
      const joined: string[] = []
      try {
        for (const channel of subscribed) {
          await subscribeChannel(channel)
          joined.push(channel)
        }
      } catch (error) {
        // `subscribeChannel` already dropped the channel that failed.
        await leave(joined).catch(() => undefined)
        throw error
      }
      return () => leave(subscribed)
    },
    async claimWake(owner, ttlMs, target) {
      const result = await options.publisher.eval(
        CLAIM_WAKE,
        1,
        wakeLock(target),
        owner,
        String(ttlMs)
      )
      return Number(result) === 1
    },
    async releaseWake(owner, target) {
      await options.publisher.eval(
        RELEASE_WAKE,
        1,
        wakeLock(target),
        owner,
        "0"
      )
    },
  }
}
