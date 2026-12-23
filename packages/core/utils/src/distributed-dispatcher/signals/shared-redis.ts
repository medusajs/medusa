import { createHash } from "crypto"
import { systemClock, waitAtMost } from "../runtime/clock"
import { acquireShared, SharedHandle } from "../shared"
import { Notifier } from "./notifier"
import { createRedisNotifier } from "./redis"

// How long closing waits for the last wakes to be sent.
const FLUSH_TIMEOUT_MS = 1000

type RedisNotifierOptions = Parameters<typeof createRedisNotifier>[0]

/**
 * A Redis connection as ioredis exposes it, of which the notifier uses the
 * publishing, subscribing and event parts.
 */
export type RedisConnection = RedisNotifierOptions["publisher"] &
  RedisNotifierOptions["subscriber"] & {
    on(event: "error", listener: (error: Error) => void): unknown
    disconnect(): void
  }

export interface SharedRedisNotifierOptions {
  url: string
  /**
   * The channel prefix, such as one from `databaseChannel`.
   */
  channel: string
  /**
   * Opens a connection to `url`, such as `new Redis(url, { lazyConnect: true })`.
   * The caller brings the driver, so this package does not depend on it.
   */
  connect(url: string): RedisConnection
  /**
   * Called once when a connection drops, and again only after it came back.
   * The driver reconnects by itself, and polling covers the gap. Every
   * caller's is called, not only the first one's.
   */
  onConnectionLost?(error: Error): void
}

/**
 * The Redis notifier of a Redis URL and channel, shared by every consumer in
 * this process, so they use one pair of connections. The first caller's
 * `connect` applies to everyone; each caller's `onConnectionLost` is called
 * until it releases its handle.
 */
export function acquireRedisNotifier<Event extends { type: string } = never>(
  options: SharedRedisNotifierOptions
): SharedHandle<Notifier<Event>> {
  // The URL can hold the Redis password.
  const url = createHash("sha256").update(options.url).digest("hex")
  const shared = acquireShared(
    `redis-notifier:${url}#${options.channel}`,
    () => connectNotifier(options),
    (connection) => connection.close()
  )
  const onConnectionLost = options.onConnectionLost
    ? (error: Error) => options.onConnectionLost!(error)
    : undefined
  if (onConnectionLost) {
    shared.value.onConnectionLost.add(onConnectionLost)
  }
  return {
    value: shared.value.notifier as Notifier<Event>,
    release: () => {
      if (onConnectionLost) {
        shared.value.onConnectionLost.delete(onConnectionLost)
      }
      return shared.release()
    },
  }
}

function connectNotifier(options: SharedRedisNotifierOptions) {
  const onConnectionLost = new Set<(error: Error) => void>()
  const connect = () => {
    const client = options.connect(options.url)
    // Without a listener a dropped connection is reported as an unhandled
    // error event.
    let reported = false
    client.on("error", (error: Error) => {
      if (!reported) {
        reported = true
        for (const listener of onConnectionLost) {
          listener(error)
        }
      }
    })
    client.on("ready", () => {
      reported = false
    })
    return client
  }
  const publisher = connect()
  const subscriber = connect()
  const notifier = createRedisNotifier<{ type: string }>({
    publisher,
    subscriber,
    channel: options.channel,
  })
  return {
    notifier,
    onConnectionLost,
    close: async () => {
      if (notifier.connected?.() !== false) {
        await waitAtMost(systemClock, notifier.flush!(), FLUSH_TIMEOUT_MS)
      }
      publisher.disconnect()
      subscriber.disconnect()
    },
  }
}
