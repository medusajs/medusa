import { Notifier, NotifierMessage, NotifierSubscribeOptions } from "./notifier"
import { createWakeWindow } from "./wake-window"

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
  off?(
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
 * Redis pub/sub. Works behind any connection pooler. Redis holds no workflow
 * state: the wake lock only stops every worker from claiming at once, and
 * losing Redis means falling back to polling.
 *
 * `channel` is a prefix. Wakes go to `<channel>:wake`, run events to
 * `<channel>:events`, and the claim key is `<channel>:wake-lock`.
 */
export function createRedisNotifier(options: {
  publisher: RedisPublisher
  subscriber: RedisSubscriber
  channel?: string
}): Notifier {
  const prefix = options.channel ?? "workflow_engine"
  const wakeChannel = `${prefix}:wake`
  const eventsChannel = `${prefix}:events`
  const wakeLock = `${prefix}:wake-lock`
  const wakes = createWakeWindow((message) =>
    options.publisher.publish(wakeChannel, JSON.stringify(message))
  )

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
    async publish(message: NotifierMessage) {
      if (message.type === "wake") {
        await wakes.send(message)
        return
      }
      await options.publisher.publish(eventsChannel, JSON.stringify(message))
    },
    async subscribe(handler, subscribeOptions?: NotifierSubscribeOptions) {
      const channels = [eventsChannel]
      if (subscribeOptions?.wake !== false) {
        channels.push(wakeChannel)
      }
      const listener = (incoming: string, message: string) => {
        if (!channels.includes(incoming)) {
          return
        }
        try {
          handler(JSON.parse(message))
        } catch {
          // A malformed message is dropped.
        }
      }
      options.subscriber.on("message", listener)
      for (const channel of channels) {
        await options.subscriber.subscribe(channel)
      }
      return async () => {
        options.subscriber.off?.("message", listener)
        for (const channel of channels) {
          await options.subscriber.unsubscribe(channel)
        }
      }
    },
    async claimWake(owner, ttlMs) {
      const result = await options.publisher.eval(
        CLAIM_WAKE,
        1,
        wakeLock,
        owner,
        String(ttlMs)
      )
      return Number(result) === 1
    },
    async releaseWake(owner) {
      await options.publisher.eval(RELEASE_WAKE, 1, wakeLock, owner, "0")
    },
  }
}
