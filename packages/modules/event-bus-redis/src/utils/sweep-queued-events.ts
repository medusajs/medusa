import type { IEventBusImportTarget, Logger } from "@medusajs/framework/types"
import {
  drainQueuedEvents,
  DrainQueuedEventsOptions,
} from "./drain-queued-events"

export type SweepQueuedEventsOptions = Omit<
  DrainQueuedEventsOptions,
  "exclusive" | "includeOrphanedActive" | "signal"
> & {
  logger: Logger
  /**
   * @defaultValue 60000
   */
  intervalMs?: number
  /**
   * How long sweeping goes on after the start, and after the last sweep that
   * found jobs or failed.
   *
   * @defaultValue 300000 (5 minutes)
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
const DEFAULT_WINDOW_MS = 5 * 60_000

/**
 * Moves the events queued in this provider's queue to `target` now and every
 * `intervalMs`, until `windowMs` passed without a sweep that found jobs or
 * failed. For a switch to another event bus during a rolling deploy:
 * instances still running this provider keep adding to the queue until they
 * stop, and each sweep moves what they added. Sweeps are exclusive across
 * processes, and also move active jobs whose worker is gone. A failed sweep is
 * logged and retried at the next one.
 */
export function sweepQueuedEvents(
  options: SweepQueuedEventsOptions,
  target: IEventBusImportTarget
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
    try {
      const result = await drainQueuedEvents(
        {
          ...drainOptions,
          exclusive: true,
          includeOrphanedActive: true,
          signal: abort.signal,
        },
        async (jobs) => {
          await target.importMessages(jobs)
        }
      )
      if (result.moved || result.skipped) {
        until = Date.now() + window
        logger.info(
          `Moved ${result.moved} events from the Redis event bus queue ${queue} to the application's event bus.${
            result.skipped
              ? ` ${result.skipped} were held by a Redis event bus worker, and left to it.`
              : ""
          }`
        )
      }
    } catch (error) {
      until = Date.now() + window
      logger.warn(
        `Couldn't move the events of the Redis event bus queue ${queue} to the application's event bus, retrying in ${Math.round(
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
