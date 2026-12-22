import type { QueuedEventsSweeper } from "@medusajs/event-bus-redis"
import type { ConfigModule, Logger } from "@medusajs/framework/types"

export const MEDUSA_CLOUD_EXECUTION_CONTEXT = "medusa-cloud"

type SweeperDependencies = {
  logger: Logger
  configModule?: ConfigModule
  eventBus?: unknown
}

/**
 * On Medusa Cloud, moves the events left in the Redis event bus's queue to
 * the Postgres event bus once a project runs it: the jobs queued before the
 * switch, and those that instances still on the Redis event bus add while
 * the deploy rolls out. Runs on worker and shared instances only, and not on
 * environments without Redis (Develop and previews use the local event bus).
 */
export async function startRedisEventBusSweeper({
  logger,
  configModule,
  eventBus,
}: SweeperDependencies): Promise<QueuedEventsSweeper | undefined> {
  const redisUrl = process.env.REDIS_URL
  const workerMode = configModule?.projectConfig?.workerMode ?? "shared"
  if (
    process.env.EXECUTION_CONTEXT !== MEDUSA_CLOUD_EXECUTION_CONTEXT ||
    !redisUrl ||
    workerMode === "server" ||
    !isPostgresEventBus(eventBus)
  ) {
    return
  }

  // Loaded only when sweeping, so other projects don't load BullMQ for it.
  const { sweepQueuedEvents } = await import("@medusajs/event-bus-redis")
  return sweepQueuedEvents({ redisUrl, logger }, eventBus)
}

function isPostgresEventBus(eventBus: unknown): eventBus is {
  importMessages: (...args: any[]) => Promise<number>
  deleteImportedMessages: (sourceIds: string[]) => Promise<number>
} {
  // `in`, not `typeof`: a lazily loaded module's stand-in returns a function
  // for any property.
  return (
    !!eventBus &&
    typeof eventBus === "object" &&
    "importMessages" in eventBus &&
    "deleteImportedMessages" in eventBus
  )
}
