import { retryDelayMs } from "@medusajs/framework/utils/distributed-dispatcher"
import { EventBusBackoff, EventBusPostgresEmitOptions } from "../types"

/**
 * Options read elsewhere or accepted for compatibility, which therefore are
 * not warned about.
 */
const KNOWN_OPTIONS = new Set([
  "attempts",
  "backoff",
  "internal",
  "groupedEventsTTL",
])

export type DeliveryOptions = {
  maxAttempts: number
  backoff: EventBusBackoff | null
}

/**
 * The options a message is delivered with. Message options win over emit
 * options, which win over the module's `jobOptions`, as in the Redis
 * provider.
 */
export function resolveDeliveryOptions(
  ...layers: (EventBusPostgresEmitOptions | undefined)[]
): DeliveryOptions {
  const merged: EventBusPostgresEmitOptions = {}
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer ?? {})) {
      // An option left undefined doesn't override a lower layer.
      if (value !== undefined) {
        merged[key] = value
      }
    }
  }
  const attempts = Number(merged.attempts)
  return {
    maxAttempts: Number.isInteger(attempts) && attempts >= 1 ? attempts : 1,
    backoff: isBackoff(merged.backoff) ? merged.backoff : null,
  }
}

/**
 * The option names this provider ignores.
 */
export function unsupportedOptions(
  options: Record<string, unknown> | undefined
): string[] {
  return Object.keys(options ?? {}).filter(
    (key) => !KNOWN_OPTIONS.has(key) && options![key] !== undefined
  )
}

/**
 * The longest delay between attempts, so a large exponential backoff still
 * retries.
 */
export const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000

/**
 * The delay before the next attempt, after `failedBefore` earlier failed
 * attempts, at most `MAX_BACKOFF_MS`. As in BullMQ, without a backoff the
 * retry is immediate, and an exponential backoff waits `delay` before the
 * first retry.
 */
export function backoffDelayMs(
  backoff: EventBusBackoff | null | undefined,
  failedBefore: number
): number {
  if (backoff == null) {
    return 0
  }
  if (typeof backoff === "number") {
    return Math.min(Math.max(0, backoff), MAX_BACKOFF_MS)
  }
  const delay = Math.min(Math.max(0, backoff.delay ?? 0), MAX_BACKOFF_MS)
  if (backoff.type === "exponential") {
    return retryDelayMs(
      { baseDelayMs: delay, maxDelayMs: MAX_BACKOFF_MS },
      failedBefore
    )
  }
  return delay
}

function isBackoff(value: unknown): value is EventBusBackoff {
  if (typeof value === "number") {
    return Number.isFinite(value)
  }
  return (
    !!value &&
    typeof value === "object" &&
    ((value as { type?: unknown }).type === "fixed" ||
      (value as { type?: unknown }).type === "exponential")
  )
}
