import { createRedisNotifier as createQueueRedisNotifier } from "@medusajs/utils/distributed-dispatcher"
import { Notifier, RunEventMessage } from "./notifier"

/**
 * The engine's Redis notifier, see `createRedisNotifier` in
 * `@medusajs/utils/distributed-dispatcher`.
 */
export function createRedisNotifier(
  options: Parameters<typeof createQueueRedisNotifier>[0]
): Notifier {
  return createQueueRedisNotifier<RunEventMessage>(options)
}
