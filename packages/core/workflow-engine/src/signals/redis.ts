import { createRedisNotifier as createQueueRedisNotifier } from "@medusajs/queue-core"
import { Notifier, RunEventMessage } from "./notifier"

/**
 * The engine's Redis notifier, see `createRedisNotifier` in
 * `@medusajs/queue-core`.
 */
export function createRedisNotifier(
  options: Parameters<typeof createQueueRedisNotifier>[0]
): Notifier {
  return createQueueRedisNotifier<RunEventMessage>(options)
}
