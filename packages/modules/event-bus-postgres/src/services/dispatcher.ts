import type { EventBusTypes, Logger } from "@medusajs/framework/types"
import {
  PeriodicTasks,
  PollingLoop,
  systemClock,
} from "@medusajs/framework/utils/distributed-dispatcher"
import type {
  Clock,
  SqlClient,
} from "@medusajs/framework/utils/distributed-dispatcher"
import { EventBusBackoff } from "../types"
import { backoffDelayMs } from "../utils/delivery-options"
import {
  CLAIM_MESSAGES,
  DELETE_AND_CLAIM_NEXT,
  DELETE_DELIVERED,
  MARK_DEAD,
  MessageRow,
  NEXT_DUE_AT,
  PURGE_BATCH_SIZE,
  PURGE_DEAD,
  PURGE_EXPIRED_GROUPS,
  RECORD_FAILURE,
  RELEASE_HELD,
} from "./sql"

/**
 * Deliveries whose lease may expire before a row is dead: a message that
 * kills its worker must not loop.
 */
export const MAX_CRASH_REDELIVERIES = 3
/**
 * How much longer than the subscriber timeout a lease lasts, on top of the
 * pool's acquire timeout, to cover the statements around the subscribers. No
 * subscriber outlives the timeout, so the lease needs no renewal.
 */
export const LEASE_MARGIN_MS = 10_000
const PURGE_EVERY_MS = 60 * 60 * 1000
const MAX_ERROR_LENGTH = 4000

export type DispatcherOptions = {
  client: SqlClient
  /**
   * Defaults to the system clock. Tests pass a fake one.
   */
  clock?: Clock
  owner: string
  logger: Logger
  concurrency: number
  pollIntervalMs: number
  subscriberTimeoutMs: number
  /**
   * The longest a statement waits for a connection, so the final write of a
   * delivery lands before its lease ends.
   */
  acquireTimeoutMs?: number
  deadLetterRetentionDays: number
  subscribersOf(eventName: string): EventBusTypes.SubscriberDescriptor[]
  toEvent(row: MessageRow): EventBusTypes.Event<unknown>
}

/**
 * Claims due messages, runs the subscribers that have not succeeded yet, and
 * deletes each message or schedules its retry. Polling alone delivers
 * everything; `wake` only shortens the wait.
 */
export class Dispatcher {
  readonly #loop: PollingLoop
  readonly #periodic: PeriodicTasks
  readonly #leaseMs: number
  readonly #clock: Clock
  // Events with a timed-out subscriber still running. Each takes a slot, so
  // an event whose subscribers always hang can't pile up past `concurrency`.
  #timedOut = 0
  #saturated = false
  #stopping = false
  #handedBack = false

  constructor(private readonly options: DispatcherOptions) {
    this.#leaseMs =
      options.subscriberTimeoutMs +
      LEASE_MARGIN_MS +
      (options.acquireTimeoutMs ?? 0)
    this.#clock = options.clock ?? systemClock
    const onError = (message: string, error: unknown) =>
      options.logger.error(`Event bus: ${message}: ${errorMessage(error)}`)

    this.#loop = new PollingLoop({
      clock: this.#clock,
      pollIntervalMs: () => options.pollIntervalMs,
      capacity: () => this.#capacity(),
      claim: (limit, track) => this.#claim(limit, track),
      nextDueAt: () => this.#nextDueAt(),
      onError,
    })
    this.#periodic = new PeriodicTasks(this.#clock, onError)
  }

  #capacity() {
    const free = this.options.concurrency - this.#timedOut
    if (free > 0) {
      this.#saturated = false
      return free
    }
    if (!this.#saturated) {
      this.#saturated = true
      this.options.logger.error(
        `Event bus: ${this.#timedOut} event(s) with timed-out subscribers that are still running hold every delivery slot; this instance delivers nothing until they return`
      )
    }
    return 0
  }

  start() {
    this.#loop.start()
    this.#periodic.start([
      {
        name: "purge-dead-letters",
        everyMs: PURGE_EVERY_MS,
        run: () => this.purgeDeadLetters(),
      },
      {
        name: "purge-expired-groups",
        everyMs: PURGE_EVERY_MS,
        run: () => this.purgeExpiredGroups(),
      },
    ])
  }

  /**
   * Stops claiming and waits up to `graceMs` for deliveries in progress. Rows
   * still held after that are handed back, due at once, so another instance
   * delivers them without waiting for the lease and the shutdown doesn't
   * count as a crash.
   */
  async stop(graceMs: number) {
    this.#stopping = true
    await Promise.all([this.#loop.stop(graceMs), this.#periodic.stop()])
    if (!this.#loop.inflight) {
      return
    }
    // The pool is released after this, so deliveries still running can't
    // write. Their rows are handed back here instead.
    this.#handedBack = true
    try {
      const { rowCount } = await this.options.client.query(RELEASE_HELD, [
        this.options.owner,
      ])
      if (rowCount) {
        this.options.logger.warn(
          `Event bus: handed back ${rowCount} event(s) still being delivered at shutdown; their subscribers may run again`
        )
      }
    } catch (error) {
      this.options.logger.error(
        `Event bus: failed to hand back events at shutdown, they are delivered again when their lease expires: ${errorMessage(error)}`
      )
    }
  }

  wake() {
    this.#loop.wake()
  }

  /**
   * Deletes dead letters past their retention, in batches.
   */
  async purgeDeadLetters() {
    await this.#purge(PURGE_DEAD, [this.options.deadLetterRetentionDays])
  }

  /**
   * Deletes grouped events whose group was never released or cleared, in
   * batches.
   */
  async purgeExpiredGroups() {
    await this.#purge(PURGE_EXPIRED_GROUPS)
  }

  async #purge(statement: string, params: unknown[] = []) {
    let deleted = PURGE_BATCH_SIZE
    while (deleted === PURGE_BATCH_SIZE) {
      deleted = (await this.options.client.query(statement, params)).rowCount
    }
  }

  async #claim(
    limit: number,
    track: (task: Promise<void>, description: string) => void
  ): Promise<number> {
    const { rows } = await this.options.client.query<MessageRow>(
      CLAIM_MESSAGES,
      [this.options.owner, this.#leaseMs, limit]
    )
    for (const row of rows) {
      track(this.#handle(row), `event ${row.event_name} (${row.id})`)
    }
    return rows.length
  }

  async #nextDueAt(): Promise<Date | null> {
    const { rows } = await this.options.client.query<{ at: Date | null }>(
      NEXT_DUE_AT
    )
    return rows[0]?.at ? new Date(rows[0].at) : null
  }

  /**
   * Delivers `first`, then, while the slot stays free, the rows each
   * successful delivery claims in its place.
   */
  async #handle(first: MessageRow) {
    let row: MessageRow | undefined = first
    while (row) {
      row = await this.#deliver(row)
    }
  }

  /**
   * Delivers one row. Returns the row claimed in its place, if any.
   */
  async #deliver(row: MessageRow): Promise<MessageRow | undefined> {
    const { owner, logger } = this.options

    // `deliveries` counts this claim. Each earlier delivery that recorded
    // nothing had its lease expire.
    const expiredLeases = row.deliveries - 1 - row.attempts
    if (expiredLeases >= MAX_CRASH_REDELIVERIES) {
      logger.error(
        `Event bus: ${row.event_name} (${row.id}) is dead: its lease expired ${expiredLeases} times without its delivery finishing`
      )
      await this.#write(row, MARK_DEAD, [
        row.id,
        owner,
        `The lease expired ${expiredLeases} times without the delivery finishing`,
      ])
      return
    }

    const completed = new Set(row.completed_subscriber_ids)
    const subscribers = this.options
      .subscribersOf(row.event_name)
      .filter(({ id }) => !completed.has(id))
    const event = this.options.toEvent(row)
    const errors: string[] = []
    const stillRunning: Promise<unknown>[] = []

    await Promise.all(
      subscribers.map(async ({ id, subscriber }) => {
        try {
          await this.#runWithTimeout(() => subscriber(event), stillRunning)
          completed.add(id)
        } catch (error) {
          logger.warn(
            `An error occurred while processing ${row.event_name} in subscriber ${id}: ${errorMessage(error)}`
          )
          errors.push(`${id}: ${errorMessage(error)}`)
        }
      })
    )
    this.#holdSlotUntilSettled(stillRunning)

    if (!errors.length) {
      if (this.#canTakeNext()) {
        return await this.#deleteAndClaimNext(row)
      }
      await this.#write(row, DELETE_DELIVERED, [row.id, owner])
      return
    }

    const attempts = row.attempts + 1
    const dead = attempts >= row.max_attempts
    const delayMs = dead
      ? 0
      : backoffDelayMs(row.backoff as EventBusBackoff | null, row.attempts)
    if (dead) {
      logger.error(
        `Event bus: ${row.event_name} (${row.id}) failed ${attempts} of ${row.max_attempts} attempts and is kept as a dead letter`
      )
    } else {
      logger.warn(
        `One or more subscribers of ${row.event_name} failed. Retrying in ${delayMs}ms (attempt ${attempts} of ${row.max_attempts})`
      )
    }
    await this.#write(row, RECORD_FAILURE, [
      row.id,
      owner,
      JSON.stringify([...completed]),
      dead,
      Math.round(delayMs),
      errors.join("\n").slice(0, MAX_ERROR_LENGTH),
    ])
    return undefined
  }

  /**
   * Whether the slot of a delivery that just finished may take another row:
   * not while stopping, nor once hung subscribers took the slot.
   */
  #canTakeNext() {
    return !this.#stopping && this.#capacity() - this.#loop.inflight >= 0
  }

  async #deleteAndClaimNext(row: MessageRow) {
    const { rows } = await this.options.client.query<{
      deleted: number
      next: MessageRow | null
    }>(DELETE_AND_CLAIM_NEXT, [row.id, this.options.owner, this.#leaseMs])
    if (!rows[0]?.deleted) {
      this.#leaseLost(row)
    }
    return rows[0]?.next ?? undefined
  }

  #leaseLost(row: MessageRow) {
    this.options.logger.warn(
      `Event bus: ${row.event_name} (${row.id}) was no longer held by this instance when its delivery finished; its subscribers may run again`
    )
  }

  /**
   * Runs a write that only the row's owner may make. None matching means the
   * lease expired, or was handed back at shutdown, and another dispatcher may
   * deliver the row again.
   */
  async #write(row: MessageRow, sql: string, params: unknown[]) {
    if (this.#handedBack) {
      this.options.logger.debug(
        `Event bus: ${row.event_name} (${row.id}) finished after it was handed back at shutdown`
      )
      return
    }
    const { rowCount } = await this.options.client.query(sql, params)
    if (!rowCount) {
      this.#leaseLost(row)
    }
  }

  /**
   * One slot per event, however many of its subscribers timed out.
   */
  #holdSlotUntilSettled(running: Promise<unknown>[]) {
    if (!running.length) {
      return
    }
    this.#timedOut++
    void Promise.allSettled(running).then(() => {
      this.#timedOut--
      this.#loop.wake()
    })
  }

  /**
   * A subscriber that outlives the timeout fails the attempt. It can't be
   * cancelled, so it keeps running in the background, added to
   * `stillRunning`.
   */
  async #runWithTimeout(
    run: () => Promise<unknown>,
    stillRunning: Promise<unknown>[]
  ) {
    const timeoutMs = this.options.subscriberTimeoutMs
    const running = Promise.resolve().then(run)
    let handle: unknown
    let timedOut = false
    try {
      await Promise.race([
        running,
        new Promise((_, reject) => {
          handle = this.#clock.setTimeout(() => {
            timedOut = true
            reject(new Error(`Subscriber timed out after ${timeoutMs}ms`))
          }, timeoutMs)
        }),
      ])
    } finally {
      this.#clock.clearTimeout(handle)
      if (timedOut) {
        stillRunning.push(running)
      }
    }
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
