import type {
  EventBusPostgresRedisQueueSource,
  IPostgresEventBusService,
} from "@medusajs/event-bus-postgres"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"

export const SKIP_REDIS_EVENT_BUS_MOVE_ENV = "MEDUSA_SKIP_REDIS_EVENT_BUS_MOVE"

const DEFAULT_QUEUE_NAME = "events-queue"
const DEFAULT_PREFIX = "RedisEventBusService"

export type MoveRedisEventBusQueueResult = {
  /**
   * Jobs read from the Redis queue.
   */
  read: number
  /**
   * Jobs stored in the Postgres event bus and removed from Redis.
   */
  moved: number
  /**
   * Jobs left in Redis because an instance running the Redis event bus took
   * them during the move. Their copies in Postgres are deleted.
   */
  leftInRedis: number
}

/**
 * Moves the events still queued in the Redis event bus's BullMQ queue, such
 * as delayed payment webhooks, to the Postgres event bus. Run by the
 * `move-redis-event-bus-jobs` migration script on the first `db:migrate`
 * after a switch, and runnable again with `medusa exec`.
 *
 * The queue is read from `source`, then the Postgres event bus's
 * `moveRedisQueue` option. Without a Redis URL in either, it falls back to
 * `EVENTS_REDIS_URL`, `projectConfig.redisUrl`, then `REDIS_URL`. Passing a
 * `source` runs the move even when it's turned off.
 */
export async function moveRedisEventBusQueue(
  container: MedusaContainer,
  source?: EventBusPostgresRedisQueueSource
): Promise<MoveRedisEventBusQueueResult> {
  const result: MoveRedisEventBusQueueResult = {
    read: 0,
    moved: 0,
    leftInRedis: 0,
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const eventBus = container.resolve<IPostgresEventBusService>(
    Modules.EVENT_BUS
  )
  const { projectConfig, modules } = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  const declaration = modules?.[Modules.EVENT_BUS]
  const configured =
    declaration && typeof declaration === "object"
      ? (declaration.options?.moveRedisQueue as
          false | EventBusPostgresRedisQueueSource | undefined)
      : undefined

  if (
    !source &&
    (configured === false ||
      process.env[SKIP_REDIS_EVENT_BUS_MOVE_ENV] === "true")
  ) {
    logger.info(
      "Not moving the Redis event bus queue to the Postgres event bus: the move is turned off."
    )
    return result
  }

  const settings = { ...(configured || {}), ...source }
  const redisUrl =
    settings.redisUrl ??
    process.env.EVENTS_REDIS_URL ??
    projectConfig.redisUrl ??
    process.env.REDIS_URL
  const queueName = settings.queueName ?? DEFAULT_QUEUE_NAME
  const prefix = settings.prefix ?? DEFAULT_PREFIX
  const pointElsewhere =
    "If the Redis event bus had queued events, set the Postgres event bus's `moveRedisQueue` option (`redisUrl`, `queueName`, `prefix`, `redisOptions`) to where its queue is, and run `moveRedisEventBusQueue` from `@medusajs/medusa/event-bus-postgres` with `medusa exec`."

  if (!redisUrl) {
    logger.warn(
      `Not moving the Redis event bus queue to the Postgres event bus: no Redis URL in \`moveRedisQueue\`, EVENTS_REDIS_URL, projectConfig.redisUrl or REDIS_URL. ${pointElsewhere}`
    )
    return result
  }

  const host = redisHost(redisUrl)
  const queue = `"${prefix}:${queueName}" at ${host}`
  let imported = 0
  let deleted = 0

  // Loaded only here, so other migrations don't load BullMQ.
  const { drainQueuedEvents } = await import("@medusajs/event-bus-redis")
  try {
    result.moved = await drainQueuedEvents(
      {
        redisUrl,
        redisOptions: settings.redisOptions,
        queueName,
        prefix,
        onNotRemoved: async (jobs) => {
          result.leftInRedis += jobs.length
          deleted += await eventBus.deleteImportedMessages(
            jobs.map((job) => job.sourceId)
          )
        },
      },
      async (jobs) => {
        result.read += jobs.length
        imported += await eventBus.importMessages(jobs)
      }
    )
  } catch (error) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Couldn't move the Redis event bus queue ${queue} to the Postgres event bus: ${
        (error as Error).message
      }. Events not moved yet are still in Redis, and running \`db:migrate\` again resumes the move. Fix the connection, point the move at the right Redis with the Postgres event bus's \`moveRedisQueue\` option, or skip it with \`moveRedisQueue: false\` or ${SKIP_REDIS_EVENT_BUS_MOVE_ENV}=true.`
    )
  }

  if (result.leftInRedis) {
    logger.warn(
      `${result.leftInRedis} events of the Redis event bus queue ${queue} were taken by instances still running the Redis event bus during the move, and are left to them (${deleted} moved copies deleted). Scale those instances down before \`db:migrate\`.`
    )
  }
  if (!result.read) {
    logger.warn(
      `No queued events found in the Redis event bus queue ${queue}, so none were moved to the Postgres event bus. ${pointElsewhere}`
    )
    return result
  }
  logger.info(
    `Moved ${result.moved} events from the Redis event bus queue ${queue} to the Postgres event bus. ${
      result.read - imported
    } of them were already stored, or held a deduplication id a pending event holds.`
  )
  return result
}

function redisHost(redisUrl: string) {
  try {
    return new URL(redisUrl).host
  } catch {
    return "the configured Redis"
  }
}
