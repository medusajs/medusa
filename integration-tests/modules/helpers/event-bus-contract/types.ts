import { IEventBusModuleService } from "@medusajs/types"

export type WorkerMode = "shared" | "worker" | "server"

export type CreateBusOptions = {
  workerMode?: WorkerMode
  /**
   * How many events the bus delivers at once.
   */
  concurrency?: number
  /**
   * Defaults for every emit, as the module's `jobOptions`.
   */
  jobOptions?: Record<string, unknown>
}

/**
 * How a provider behaves where providers legitimately differ. Every test of
 * the suite asserts the behaviour declared here, so a difference is stated
 * per provider and never skipped.
 */
export type EventBusContractBehaviour = {
  /**
   * Whether a bus can store events that another bus delivers, as separate
   * server and worker instances do. Without it, backlog tests emit and deliver
   * on one bus.
   */
  crossInstance: boolean
  /**
   * `read`: a message's own `options` win over the emit's, which win over
   * the module's `jobOptions`. `ignored`: only the emit's options are read.
   */
  messageOptions: "read" | "ignored"
  /**
   * When interceptors see an event emitted with a delay.
   */
  interceptors: "at-emit" | "at-delivery"
  /**
   * `failed-only`: failed subscribers run again, up to `attempts`, after
   * `backoff`. `none`: subscribers run once and errors are logged.
   */
  retries: "failed-only" | "none"
  /**
   * Whether a lower `priority` is delivered first.
   */
  priority: "honoured" | "ignored"
  /**
   * `none`: every emit is delivered. `while-pending`: an emit is dropped while
   * one with the same id is pending, and accepted once it was delivered, even
   * with a `ttl`. `ttl`: as `while-pending`, and for `ttl` after.
   */
  dedup: "none" | "while-pending" | "ttl"
  /**
   * Whether events of one `orderingKey` are delivered one at a time, in emit
   * order.
   */
  ordering: "per-key" | "ignored"
  /**
   * `kept`: a delivery that exhausts its attempts is listed by
   * `listDeadLetters` and can be retried. `dropped`: it is logged only.
   */
  failedDeliveries: "kept" | "dropped"
  /**
   * The time after which a running subscriber fails its attempt, or `none`
   * when a subscriber may run as long as it takes.
   */
  subscriberTimeoutMs: number | "none"
}

export type EventBusContractProvider = {
  name: string
  behaviour: EventBusContractBehaviour
  /**
   * Runs once before the suite, for example to create a database.
   */
  setup?: () => Promise<void>
  teardown?: () => Promise<void>
  /**
   * A bus as one instance of the app would have it. It doesn't deliver until
   * `start`.
   */
  createBus: (options?: CreateBusOptions) => Promise<IEventBusModuleService>
  start: (bus: IEventBusModuleService) => Promise<void>
  /**
   * Stops the bus and frees what it holds.
   */
  shutdown: (bus: IEventBusModuleService) => Promise<void>
  /**
   * Removes every stored event, after the buses of a test are shut down.
   */
  reset: () => Promise<void>
}
