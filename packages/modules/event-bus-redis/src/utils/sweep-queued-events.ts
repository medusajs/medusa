import type { Logger } from "@medusajs/framework/types"
import {
  drainQueuedEvents,
  DrainQueuedEventsOptions,
  QueuedEventJob,
} from "./drain-queued-events"

/**
 * Where swept events go, such as the Postgres event bus.
 */
export type QueuedEventsTarget = {
  /**
   * Stores the events. Storing an event already stored, by `sourceId`, must
   * insert nothing, since a sweep that stopped before removing its jobs moves
   * them again.
   */
  importMessages(events: QueuedEventJob[]): Promise<number>
  /**
   * Deletes stored events, by `sourceId`, whose jobs stayed in the queue.
   */
  deleteImportedMessages(sourceIds: string[]): Promise<number>
}

export type SweepQueuedEventsOptions = Omit<
  DrainQueuedEventsOptions,
  "onNotRemoved" | "exclusive" | "includeOrphanedActive" | "signal"
> & {
  logger: Logger
  /**
   * @defaultValue 60000
   */
  intervalMs?: number
  /**
   * How long sweeping goes on after the start, and after the last sweep that
   * found events.
   *
   * @defaultValue 1800000 (30 minutes)
   */
  windowMs?: number
}

export type QueuedEventsSweeper = {
  /**
   * Stops sweeping, after the batch being moved.
   */
  stop(): Promise<void>
}

const DEFAULT_INTERVAL_MS = 60_000
const DEFAULT_WINDOW_MS = 30 * 60_000

/**
 * Moves the events queued in this provider's queue to `target` now and every
 * `intervalMs`, until nothing was found for `windowMs`. For a switch to
 * another event bus during a rolling deploy: instances still running this
 * provider keep adding to the queue until they stop, and each sweep moves
 * what they added. Sweeps are exclusive across processes, and also move
 * active jobs whose worker is gone. A failed sweep is logged and retried at
 * the next one.
 */
export function sweepQueuedEvents(
  options: SweepQueuedEventsOptions,
  target: QueuedEventsTarget
): QueuedEventsSweeper {
  const { logger, intervalMs, windowMs, ...drainOptions } = options
  const interval = intervalMs ?? DEFAULT_INTERVAL_MS
  const window = windowMs ?? DEFAULT_WINDOW_MS
  const queue = `"${drainOptions.prefix ?? "RedisEventBusService"}:${
    drainOptions.queueName ?? "events-queue"
  }"`
  const abort = new AbortController()
  let until = Date.now() + window
  let timer: NodeJS.Timeout | undefined
  let sweeping: Promise<void> | undefined

  const sweep = async () => {
    let deleted = 0
    try {
      const result = await drainQueuedEvents(
        {
          ...drainOptions,
          exclusive: true,
          includeOrphanedActive: true,
          signal: abort.signal,
          onNotRemoved: async (jobs) => {
            deleted += await target.deleteImportedMessages(
              jobs.map((job) => job.sourceId)
            )
          },
        },
        async (jobs) => {
          await target.importMessages(jobs)
        }
      )
      if (result.read) {
        until = Date.now() + window
        logger.info(
          `Moved ${result.moved} events from the Redis event bus queue ${queue} to the Postgres event bus.${
            result.read > result.moved
              ? ` ${
                  result.read - result.moved
                } were taken by a Redis event bus worker meanwhile, and left to it (${deleted} moved copies deleted).`
              : ""
          }`
        )
      }
    } catch (error) {
      logger.warn(
        `Couldn't move the events of the Redis event bus queue ${queue} to the Postgres event bus, retrying in ${Math.round(
          interval / 1000
        )}s: ${(error as Error).message}`
      )
    }
  }

  const next = () => {
    if (abort.signal.aborted || Date.now() >= until) {
      return
    }
    sweeping = sweep().finally(() => {
      sweeping = undefined
      if (!abort.signal.aborted) {
        timer = setTimeout(next, interval)
        timer.unref()
      }
    })
  }

  next()

  return {
    stop: async () => {
      abort.abort()
      clearTimeout(timer)
      await sweeping
    },
  }
}
