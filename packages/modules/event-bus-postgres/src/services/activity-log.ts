import type { Clock } from "@medusajs/framework/utils/distributed-dispatcher"

export const ACTIVITY_LOG_INTERVAL_MS = 60_000

/**
 * The subscriber named by a dead letter whose worker died while delivering
 * it: which of its subscribers was running is unknown.
 */
const UNKNOWN_SUBSCRIBER = "unknown"

type SubscriberActivity = {
  event_name: string
  subscriber_id: string
  succeeded: number
  failed: number
  dead: number
  duration_sum_ms: number
  duration_max_ms: number
}

type QueueTotals = Record<string, number>

export type WriteLine = (line: string) => void

/**
 * Not the logger: `LOG_LEVEL` or a custom logger would hide lines that
 * monitoring reads, and `logActivity` already turns them on and off.
 */
export const writeToStdout: WriteLine = (line) => {
  process.stdout.write(`${line}\n`)
}

/**
 * Writes what the event bus did, at most once a minute, for monitoring that
 * reads logs instead of metrics. Lines are flat JSON, one per event and
 * subscriber plus one for the queue, because log queries can't sum values
 * nested in a list.
 *
 * The timer starts with the first record, so an instance with nothing to
 * report writes nothing.
 */
export class ActivityLog {
  readonly #subscribers = new Map<string, SubscriberActivity>()
  // The highest totals since the last write, and the last ones reported.
  #queue: QueueTotals | undefined
  #latestQueue: QueueTotals | undefined
  #loggedQueue: string | undefined
  #timer: unknown
  #closed = false

  constructor(
    private readonly writeLine: WriteLine,
    private readonly clock: Clock
  ) {}

  delivered(
    eventName: string,
    subscriberId: string,
    outcome: "success" | "failure",
    durationMs: number
  ) {
    const activity = this.#activityOf(eventName, subscriberId)
    activity[outcome === "success" ? "succeeded" : "failed"]++
    activity.duration_sum_ms += durationMs
    activity.duration_max_ms = Math.max(activity.duration_max_ms, durationMs)
    this.#schedule()
  }

  /**
   * An event failed for good because of `subscriberIds`, or, without any,
   * because its workers died.
   */
  dead(eventName: string, subscriberIds: string[]) {
    const ids = subscriberIds.length ? subscriberIds : [UNKNOWN_SUBSCRIBER]
    for (const id of new Set(ids)) {
      this.#activityOf(eventName, id).dead++
    }
    this.#schedule()
  }

  /**
   * Keeps the highest totals since the last write, so a burst that drained
   * in between still shows.
   */
  queue(totals: QueueTotals) {
    this.#latestQueue = totals
    const highest = { ...totals }
    for (const [key, value] of Object.entries(this.#queue ?? {})) {
      highest[key] = Math.max(highest[key] ?? 0, value)
    }
    this.#queue = highest
    if (this.#hasQueueNews()) {
      this.#schedule()
    }
  }

  /**
   * Writes what is left, and ignores later records.
   */
  close() {
    // The second write reports the latest queue, if the first differed from it.
    this.#write()
    this.#write()
    this.clock.clearTimeout(this.#timer)
    this.#closed = true
  }

  #activityOf(eventName: string, subscriberId: string) {
    const key = JSON.stringify([eventName, subscriberId])
    let activity = this.#subscribers.get(key)
    if (!activity) {
      activity = {
        event_name: eventName,
        subscriber_id: subscriberId,
        succeeded: 0,
        failed: 0,
        dead: 0,
        duration_sum_ms: 0,
        duration_max_ms: 0,
      }
      this.#subscribers.set(key, activity)
    }
    return activity
  }

  /**
   * An unchanged queue is only worth a line while due events wait, and an
   * empty one only once it follows a line that wasn't.
   */
  #hasQueueNews() {
    if (!this.#queue) {
      return false
    }
    if (this.#loggedQueue === undefined) {
      return Object.values(this.#queue).some((total) => total > 0)
    }
    return (
      this.#queue.lag_ms > 0 ||
      JSON.stringify(this.#queue) !== this.#loggedQueue
    )
  }

  #schedule() {
    if (this.#closed || this.#timer !== undefined) {
      return
    }
    this.#timer = this.clock.setTimeout(() => {
      this.#timer = undefined
      this.#write()
    }, ACTIVITY_LOG_INTERVAL_MS)
    ;(this.#timer as { unref?: () => void }).unref?.()
  }

  #write() {
    if (this.#closed) {
      return
    }
    for (const activity of this.#subscribers.values()) {
      this.#log("event_bus.deliveries", activity)
    }
    this.#subscribers.clear()

    if (this.#queue && this.#hasQueueNews()) {
      this.#log("event_bus.queue", this.#queue)
      this.#loggedQueue = JSON.stringify(this.#queue)
    }
    this.#queue = undefined

    // An idle instance takes no more samples, so without a line of its own
    // the end of a burst would go unreported until the next event.
    if (
      this.#latestQueue &&
      this.#loggedQueue !== undefined &&
      JSON.stringify(this.#latestQueue) !== this.#loggedQueue
    ) {
      this.queue(this.#latestQueue)
    }
  }

  #log(type: string, fields: Record<string, unknown>) {
    this.writeLine(JSON.stringify({ type, ...fields }))
  }
}
