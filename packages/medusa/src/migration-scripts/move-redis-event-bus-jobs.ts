import type { IPostgresEventBusService } from "@medusajs/event-bus-postgres"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  defineFileConfig,
  Modules,
} from "@medusajs/framework/utils"

const QUEUE_NAME = "events-queue"

/**
 * Moves the events still queued in the Redis event bus's BullMQ queue, such as
 * delayed payment webhooks, to the Postgres event bus, so switching providers
 * loses none. Reads the queue at `projectConfig.redisUrl`, with the Redis
 * provider's default queue name and prefix.
 */
export default async function moveRedisEventBusJobs({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const eventBus = container.resolve<IPostgresEventBusService>(
    Modules.EVENT_BUS
  )
  const { projectConfig } = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  if (!projectConfig.redisUrl) {
    logger.info(
      "No redisUrl in the project config, so there's no Redis event bus queue to move to the Postgres event bus."
    )
    return
  }

  // Loaded only here, so other migrations don't load BullMQ.
  const { drainQueuedEvents } = await import("@medusajs/event-bus-redis")
  let read = 0
  let imported = 0
  const moved = await drainQueuedEvents(
    { redisUrl: projectConfig.redisUrl, queueName: QUEUE_NAME },
    async (jobs) => {
      read += jobs.length
      imported += await eventBus.importMessages(jobs)
    }
  )
  logger.info(
    `Moved ${moved} events from the Redis event bus queue "${QUEUE_NAME}" at ${redisHost(
      projectConfig.redisUrl
    )} to the Postgres event bus. ${
      read - imported
    } of them were already stored, or held a deduplication id a pending event holds.`
  )
}

function redisHost(redisUrl: string) {
  try {
    return new URL(redisUrl).host
  } catch {
    return "the project's redisUrl"
  }
}

/**
 * Disabled until the project runs the Postgres event bus, so the script runs
 * on the first `db:migrate` after a switch from the Redis event bus, not on the
 * first after an upgrade. A disabled script isn't recorded as executed.
 */
defineFileConfig({
  isDisabled: () => {
    const eventBus = MedusaModule.getModuleInstance(Modules.EVENT_BUS)?.[
      Modules.EVENT_BUS
    ]
    // `in`, not `typeof`: a lazily loaded module's stand-in returns a function
    // for any property.
    return !(eventBus && "importMessages" in eventBus)
  },
})
