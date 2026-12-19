import {
  metrics,
  ObservableCallback,
} from "@medusajs/framework/opentelemetry/api"

const METER_NAME = "@medusajs/event-bus-postgres"

export type QueueStatus = "pending" | "waiting" | "dead"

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
 * took during a pass, so reading them never queries the database.
 */
export class EventBusMetrics {
  #samples = new Map<string, QueueSample>()
  readonly #deliveries
  readonly #duration
  readonly #deadLetters
  readonly #unobserve: Array<() => void> = []

  constructor() {
    const meter = metrics.getMeter(METER_NAME)
    this.#deliveries = meter.createCounter("event_bus.deliveries", {
      description:
        "Subscriber runs, by event, subscriber and outcome (success or failure)",
    })
    this.#duration = meter.createHistogram("event_bus.delivery.duration", {
      description: "How long a subscriber ran, by event and subscriber",
      unit: "ms",
    })
    this.#deadLetters = meter.createCounter("event_bus.dead_letters", {
      description: "Events whose delivery failed for good, by event",
    })
    const depth = meter.createObservableGauge("event_bus.queue.depth", {
      description:
        "Events in the queue, by event and status (pending, waiting or dead), as of the last sample",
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
    const attributes = { event_name: eventName, subscriber_id: subscriberId }
    this.#deliveries.add(1, { ...attributes, outcome })
    this.#duration.record(durationMs, attributes)
  }

  dead(eventName: string) {
    this.#deadLetters.add(1, { event_name: eventName })
  }

  /**
   * Replaces the sample. Events missing from it are reported as 0 once, so a
   * drained queue reads 0 rather than its last depth, then dropped.
   */
  sampled(samples: QueueSample[]) {
    const next = new Map<string, QueueSample>()
    for (const sample of samples) {
      next.set(`${sample.status}:${sample.eventName}`, sample)
    }
    for (const [key, previous] of this.#samples) {
      if (!next.has(key) && previous.count !== 0) {
        next.set(key, { ...previous, count: 0, lagMs: null })
      }
    }
    this.#samples = next
  }

  /**
   * Nothing is pending or waiting: known without a query, from the
   * dispatcher's look-ahead. Dead letters keep their last sample.
   */
  drained() {
    this.sampled(
      [...this.#samples.values()].filter(({ status }) => status === "dead")
    )
  }
}
