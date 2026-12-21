import { EventPriority } from "@medusajs/framework/utils"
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
  "delay",
  "priority",
  "jobId",
  "deduplication",
  "debounce",
  "orderingKey",
])

/**
 * The only deduplication setting read: windows that outlast the message
 * (`ttl`) and debounce modes (`extend`, `replace`) are not supported.
 */
const DEDUP_OPTIONS = ["deduplication", "debounce"]

export type DeliveryOptions = {
  maxAttempts: number
  backoff: EventBusBackoff | null
  /**
   * Lower is claimed first.
   */
  priority: number
  delayMs: number
  /**
   * `job:<jobId>` or `dedup:<deduplication id>`, kept apart as in BullMQ.
   */
  dedupId: string | null
  orderingKey: string | null
  /**
   * Options whose value was invalid and was replaced by the default.
   */
  invalid: string[]
  /**
   * Options whose value was above its maximum and was lowered to it.
   */
  clamped: string[]
}

/**
 * The longest `delay` and `groupedEventsTTL`, which keeps `available_at`
 * within what Postgres stores.
 */
export const MAX_DELAY_MS = 365 * 24 * 60 * 60 * 1000
// Keeps a key within the btree entry size of the ordering indexes.
export const MAX_ORDERING_KEY_LENGTH = 512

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
  const invalid: string[] = []
  const clamped: string[] = []
  const attempts = Number(merged.attempts)

  let priority: number = merged.internal
    ? EventPriority.LOWEST
    : EventPriority.DEFAULT
  if (merged.priority !== undefined) {
    if (isPriority(merged.priority)) {
      priority = merged.priority
    } else {
      invalid.push("priority")
      priority = EventPriority.DEFAULT
    }
  }

  let delayMs = 0
  if (merged.delay !== undefined) {
    if (
      typeof merged.delay === "number" &&
      Number.isFinite(merged.delay) &&
      merged.delay >= 0
    ) {
      delayMs = Math.round(merged.delay)
      if (delayMs > MAX_DELAY_MS) {
        delayMs = MAX_DELAY_MS
        clamped.push("delay")
      }
    } else {
      invalid.push("delay")
    }
  }

  let orderingKey: string | null = null
  if (merged.orderingKey !== undefined && merged.orderingKey !== null) {
    if (typeof merged.orderingKey === "string" && merged.orderingKey !== "") {
      orderingKey = merged.orderingKey
    } else {
      invalid.push("orderingKey")
    }
  }

  return {
    maxAttempts: Number.isInteger(attempts) && attempts >= 1 ? attempts : 1,
    backoff: isBackoff(merged.backoff) ? merged.backoff : null,
    priority,
    delayMs,
    dedupId: dedupIdOf(merged),
    orderingKey,
    invalid,
    clamped,
  }
}

/**
 * The option names this provider ignores, such as BullMQ options with no
 * equivalent. Deduplication settings other than `id` are named as
 * `deduplication.<key>`.
 */
export function unsupportedOptions(
  options: Record<string, unknown> | undefined
): string[] {
  const unsupported: string[] = []
  for (const [key, value] of Object.entries(options ?? {})) {
    if (value === undefined) {
      continue
    }
    if (!KNOWN_OPTIONS.has(key)) {
      unsupported.push(key)
      continue
    }
    if (DEDUP_OPTIONS.includes(key) && value && typeof value === "object") {
      for (const [setting, settingValue] of Object.entries(value)) {
        if (setting !== "id" && settingValue !== undefined) {
          unsupported.push(`${key}.${setting}`)
        }
      }
    }
  }
  return unsupported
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

function dedupIdOf(options: EventBusPostgresEmitOptions): string | null {
  if (isPresentId(options.jobId)) {
    return `job:${options.jobId}`
  }
  const dedupId = options.deduplication?.id ?? options.debounce?.id
  return isPresentId(dedupId) ? `dedup:${dedupId}` : null
}

function isPresentId(id: unknown): id is string | number {
  return (typeof id === "string" && id !== "") || typeof id === "number"
}

function isPriority(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= EventPriority.LOWEST
  )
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
