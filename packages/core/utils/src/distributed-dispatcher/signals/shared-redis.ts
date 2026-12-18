import { acquireShared, SharedHandle } from "../shared"
import { Notifier } from "./notifier"
import { createRedisNotifier } from "./redis"

/**
 * A Redis connection as ioredis exposes it, of which the notifier uses the
 * publishing, subscribing and event parts.
 */
export type RedisConnection = Parameters<
  typeof createRedisNotifier
>[0]["publisher"] &
  Parameters<typeof createRedisNotifier>[0]["subscriber"] & {
    on(event: "error", listener: (error: Error) => void): unknown
    disconnect(): void
  }

export interface SharedRedisNotifierOptions {
  url: string
  /**
   * The channel prefix, see `databaseChannel`.
   */
  channel?: string
  /**
   * Opens a connection to `url`, such as `new Redis(url, { lazyConnect: true })`.
   * The caller brings the driver, so this package does not depend on it.
   */
  connect(url: string): RedisConnection
  /**
   * Called once when a connection drops, and again only after it came back.
   * The driver reconnects by itself, and polling covers the gap.
   */
  onConnectionLost?(error: Error): void
}

/**
 * The Redis notifier of a Redis URL and channel, shared by every consumer in
 * this process: the workflow engine and the event bus of one application use
 * one pair of connections. The first caller's `connect` and
 * `onConnectionLost` apply to everyone. A consumer reads only its own target's
 * wakes.
 */
export function acquireRedisNotifier<Event extends { type: string } = never>(
  options: SharedRedisNotifierOptions
): SharedHandle<Notifier<Event>> {
  const shared = acquireShared(
    `redis-notifier:${options.url}#${options.channel ?? ""}`,
    () => connectNotifier(options),
    (connection) => connection.close()
  )
  return {
    value: shared.value.notifier as Notifier<Event>,
    release: () => shared.release(),
  }
}

function connectNotifier(options: SharedRedisNotifierOptions) {
  const connect = () => {
    const client = options.connect(options.url)
    // Without a listener a dropped connection is reported as an unhandled
    // error event.
    let reported = false
    client.on("error", (error: Error) => {
      if (!reported) {
        reported = true
        options.onConnectionLost?.(error)
      }
    })
    client.on("ready", () => {
      reported = false
    })
    return client
  }
  const publisher = connect()
  const subscriber = connect()
  return {
    notifier: createRedisNotifier<{ type: string }>({
      publisher,
      subscriber,
      channel: options.channel,
    }),
    close: () => {
      publisher.disconnect()
      subscriber.disconnect()
    },
  }
}
