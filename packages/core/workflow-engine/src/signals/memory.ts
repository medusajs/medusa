import { createMemoryNotifier as createQueueMemoryNotifier } from "@medusajs/queue-core"
import { Notifier, RunEventMessage } from "./notifier"

/**
 * Delivers messages to every engine in this process that shares it.
 */
export function createMemoryNotifier(): Notifier {
  return createQueueMemoryNotifier<RunEventMessage>()
}
