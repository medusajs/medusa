import { createMemoryNotifier as createDispatcherMemoryNotifier } from "@medusajs/utils/distributed-dispatcher"
import { Notifier, RunEventMessage } from "./notifier"

/**
 * Delivers messages to every engine in this process that shares it.
 */
export function createMemoryNotifier(): Notifier {
  return createDispatcherMemoryNotifier<RunEventMessage>()
}
