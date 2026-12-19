import { createRedisNotifier as createDispatcherRedisNotifier } from "@medusajs/utils/distributed-dispatcher"
import { Notifier, RunEventMessage } from "./notifier"

/**
 * The engine's Redis notifier, see `createRedisNotifier` in
 * `@medusajs/utils/distributed-dispatcher`. `channel` defaults to
 * `workflow_engine`.
 */
export function createRedisNotifier(
  options: Omit<
    Parameters<typeof createDispatcherRedisNotifier>[0],
    "channel"
  > & { channel?: string }
): Notifier {
  return createDispatcherRedisNotifier<RunEventMessage>({
    ...options,
    channel: options.channel ?? "workflow_engine",
  })
}
