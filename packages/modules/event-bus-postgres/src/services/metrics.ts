import {
  metrics,
  ObservableCallback,
} from "@medusajs/framework/opentelemetry/api"
import type { ActivityLog } from "./activity-log"

const METER_NAME = "@medusajs/event-bus-postgres"
const DURATION_BUCKETS_MS = [100, 1_000, 10_000]

export type QueueStatus = "pending" | "dead"

export type QueueSample = {
  eventName: string
  status: QueueStatus
  count: number
  /**
   * How long the oldest due pending row of the event has waited, in
   * milliseconds. Null when none is due.
   */
  lagMs: number | null
}

export type DeliveryOutcome = "success" | "failure"

/**
 * The provider's metrics, recorded through the OpenTelemetry API: they are
 * exported when the application registers a meter provider (`registerOtel`
 * with a `metricReader`), and cost nothing otherwise.
 *
 * Queue depth and lag are gauges read from the last sample the dispatcher
 * took during a pass, so reading them never queries the database. They
 * describe the whole queue, so every delivering instance reports the same
 * values: aggregate them across instances with `max`, not `sum`.
 *
 * With an `activityLog`, the same records also go to the log.
 */
export class EventBusMetrics {
  #samples = new Map<string, QueueSample>()
  readonly #deliveries
  readonly #duration
  readonly #deadLetters
  readonly #unobserve: Array<() => void> = []

  constructor(private readonly activityLog?: ActivityLog) {
    const meter = metrics.getMeter(METER_NAME)
    this.#deliveries = meter.createCounter("event_bus.deliveries", {
      description:
        "Subscriber runs, by event, subscriber (anonymous without a subscriberId) and outcome (success or failure)",
    })
    this.#duration = meter.createHistogram("event_bus.delivery.duration", {
      // Not by subscriber, so the buckets repeat per event only.
      description: "How long a subscriber ran, by event",
      unit: "ms",
      // Each bucket is a series per event: the default 16 buckets cost 18
      // series per event, these 6. They split fast, slow and near-timeout
      // runs; an application's own View overrides them.
      advice: { explicitBucketBoundaries: DURATION_BUCKETS_MS },
    })
    this.#deadLetters = meter.createCounter("event_bus.dead_letters", {
      description: "Events whose delivery failed for good, by event",
    })
    const depth = meter.createObservableGauge("event_bus.queue.depth", {
      description:
        "Events in the queue, by event and status (pending or dead), as of the last sample",
    })
    const observeDepth: ObservableCallback = (result) => {
      for (const sample of this.#samples.values()) {
        result.observe(sample.count, {
          event_name: sample.eventName,
          status: sample.status,
        })
      }
    }
    const lag = meter.createObservableGauge("event_bus.queue.lag", {
      description:
        "How long the oldest due event has waited to be claimed, by event, as of the last sample",
      unit: "ms",
    })
    const observeLag: ObservableCallback = (result) => {
      for (const sample of this.#samples.values()) {
        if (sample.status === "pending") {
          result.observe(sample.lagMs ?? 0, { event_name: sample.eventName })
        }
      }
    }
    depth.addCallback(observeDepth)
    lag.addCallback(observeLag)
    this.#unobserve.push(
      () => depth.removeCallback(observeDepth),
      () => lag.removeCallback(observeLag)
    )
  }

  /**
   * Stops reporting the gauges, when the dispatcher stops.
   */
  close() {
    this.activityLog?.close()
    for (const unobserve of this.#unobserve.splice(0)) {
      unobserve()
    }
  }

  delivered(
    eventName: string,
    subscriberId: string,
    outcome: DeliveryOutcome,
    durationMs: number
  ) {
    this.#deliveries.add(1, {
      event_name: eventName,
      subscriber_id: subscriberId,
      outcome,
    })
    this.#duration.record(durationMs, { event_name: eventName })
    this.activityLog?.delivered(eventName, subscriberId, outcome, durationMs)
  }

  /**
   * `subscriberIds` are the subscribers that failed, none when the event's
   * workers died.
   */
  dead(eventName: string, subscriberIds: string[] = []) {
    this.#deadLetters.add(1, { event_name: eventName })
    this.activityLog?.dead(eventName, subscriberIds)
  }

  /**
   * Replaces the sample of one status. Events missing from it are reported as
   * 0 once, so a drained queue reads 0 rather than its last depth, then
   * dropped.
   */
  sampled(status: QueueStatus, samples: QueueSample[]) {
    const next = new Map<string, QueueSample>()
    for (const [key, previous] of this.#samples) {
      if (previous.status !== status) {
        next.set(key, previous)
      }
    }
    for (const sample of samples) {
      next.set(`${status}:${sample.eventName}`, sample)
    }
    for (const [key, previous] of this.#samples) {
      if (
        previous.status === status &&
        !next.has(key) &&
        previous.count !== 0
      ) {
        next.set(key, { ...previous, count: 0, lagMs: null })
      }
    }
    this.#samples = next
    this.activityLog?.queue(this.#totals())
  }

  #totals() {
    const totals = { pending: 0, dead: 0, lag_ms: 0 }
    for (const { status, count, lagMs } of this.#samples.values()) {
      totals[status] += count
      totals.lag_ms = Math.max(totals.lag_ms, lagMs ?? 0)
    }
    return totals
  }

  /**
   * Nothing is pending: known without a query, from the dispatcher's
   * look-ahead.
   */
  drained() {
    this.sampled("pending", [])
  }
}
