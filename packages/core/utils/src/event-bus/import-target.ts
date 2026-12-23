import type { IEventBusImportTarget } from "@medusajs/types"

/**
 * Whether an event bus can take over the events another event bus left
 * queued, such as the Postgres event bus.
 */
export function isEventBusImportTarget(
  eventBus: unknown
): eventBus is IEventBusImportTarget {
  return (
    !!eventBus &&
    typeof (eventBus as IEventBusImportTarget).importMessages === "function"
  )
}
