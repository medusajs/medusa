import type { EventBusTypes, Logger } from "@medusajs/framework/types"
import {
  PeriodicTasks,
  PollingLoop,
  systemClock,
} from "@medusajs/framework/utils/distributed-dispatcher"
import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import { EventBusBackoff } from "../types"
import { backoffDelayMs } from "../utils/delivery-options"
import {
  CLAIM_MESSAGES,
  DELETE_DELIVERED,
  MARK_DEAD,
  MessageRow,
  NEXT_DUE_AT,
  PURGE_BATCH_SIZE,
  PURGE_DEAD,
  PURGE_EXPIRED_GROUPS,
  QUEUE_STATS,
  QueueStatsRow,
  RECORD_FAILURE,
  STRANDED_KEYS,
} from "./sql"
import { Transaction, withOrderingKeys } from "./ordering"
import { EventBusMetrics } from "./metrics"

/**
 * Deliveries whose lease may expire before a row is dead: a message that
 * kills its worker must not loop.
 */
export const MAX_CRASH_REDELIVERIES = 3
/**
 * How much longer than the subscriber timeout a lease lasts, to cover the
 * statements around the subscribers. No subscriber outlives the timeout, so
 * the lease needs no renewal.
 */
export const LEASE_MARGIN_MS = 10_000
const PURGE_EVERY_MS = 60 * 60 * 1000
// In idle mode, how long maintenance may wait for the database to be in use.
const IDLE_MAINTENANCE_MS = 12 * 60 * 60 * 1000
// How often a pass also samples the queue for the depth and lag metrics.
const SAMPLE_EVERY_MS = 15_000
const MAX_ERROR_LENGTH = 4000

export type DispatcherOptions = {
  client: SqlClient
  /**
   * Runs `run` in a transaction on the same database as `client`.
   */
  transaction: Transaction
  owner: string
  logger: Logger
  concurrency: number
  pollIntervalMs: number
  /**
   * Idle mode: the poll interval in place of `pollIntervalMs`, and
   * maintenance runs only while the database is in use.
   */
  idlePollIntervalMs?: number
  subscriberTimeoutMs: number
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
  readonly #client: SqlClient
  readonly #transaction: Transaction
  readonly #idle: boolean
  readonly metrics = new EventBusMetrics()
  #sampledAt: number | undefined

  constructor(private readonly options: DispatcherOptions) {
    this.#leaseMs = options.subscriberTimeoutMs + LEASE_MARGIN_MS
    this.#idle = options.idlePollIntervalMs !== undefined
    const onError = (message: string, error: unknown) =>
      options.logger.error(`Event bus: ${message}: ${errorMessage(error)}`)

    // Every statement marks the database as in use, so idle-mode maintenance
    // runs while it is awake anyway.
    this.#client = this.tracked(options.client)
    this.#transaction = (run) =>
      options.transaction((client) => run(this.tracked(client)))

    this.#loop = new PollingLoop({
      clock: systemClock,
      pollIntervalMs: () =>
        options.idlePollIntervalMs ?? options.pollIntervalMs,
      capacity: () => options.concurrency,
      claim: (limit, track) => this.#claim(limit, track),
      nextDueAt: () => this.#nextDueAt(),
      onError,
    })
    this.#periodic = new PeriodicTasks(
      systemClock,
      onError,
      this.#idle ? { quiet: { maxIdleMs: IDLE_MAINTENANCE_MS } } : {}
    )
  }

  /**
   * Reports the statements `client` sends as database activity.
   */
  tracked(client: SqlClient): SqlClient {
    return {
      query: (sql, params) => {
        this.activity()
        return client.query(sql, params)
      },
    }
  }

  /**
   * Records that the database is in use, such as by an emit.
   */
  activity() {
    this.#periodic.activity()
  }

  start() {
    this.#loop.start()
    this.#periodic.start([
      {
        name: "purge-dead-letters",
        everyMs: PURGE_EVERY_MS,
        whenActive: true,
        run: () => this.purgeDeadLetters(),
      },
      {
        name: "purge-expired-groups",
        everyMs: PURGE_EVERY_MS,
        whenActive: true,
        run: () => this.purgeExpiredGroups(),
      },
      {
        name: "promote-stranded-keys",
        everyMs: PURGE_EVERY_MS,
        whenActive: true,
        run: () => this.promoteStrandedKeys(),
      },
    ])
  }

  async stop(graceMs: number) {
    await Promise.all([this.#loop.stop(graceMs), this.#periodic.stop()])
    this.metrics.close()
  }

  wake() {
    this.#loop.wake()
  }

  /**
   * Deletes dead letters past their retention, in batches.
   */
  async purgeDeadLetters() {
    await this.#purge(PURGE_DEAD)
  }

  /**
   * Deletes grouped events whose group was never released or cleared, in
   * batches.
   */
  async purgeExpiredGroups() {
    await this.#purge(PURGE_EXPIRED_GROUPS)
  }

  /**
   * Gives a head to every ordering key that has waiting rows but none
   * pending. Nothing this provider does leaves such a key, so this only
   * repairs one left by hand.
   */
  async promoteStrandedKeys() {
    const { rows } = await this.#client.query<{ key: string }>(STRANDED_KEYS)
    if (!rows.length) {
      return
    }
    const { promoted } = await withOrderingKeys(
      this.#transaction,
      rows.map(({ key }) => key),
      async () => {}
    )
    if (promoted) {
      this.wake()
    }
  }

  async #purge(statement: string) {
    let deleted = PURGE_BATCH_SIZE
    while (deleted === PURGE_BATCH_SIZE) {
      deleted = (await this.#client.query(statement)).rowCount
    }
  }

  async #claim(
    limit: number,
    track: (task: Promise<void>, description: string) => void
  ): Promise<number> {
    const { rows } = await this.#client.query<MessageRow>(CLAIM_MESSAGES, [
      this.options.owner,
      this.#leaseMs,
      limit,
    ])
    for (const row of rows) {
      track(this.#handle(row), `event ${row.event_name} (${row.id})`)
    }
    await this.#sample()
    return rows.length
  }

  /**
   * Samples the queue for the depth and lag metrics, at most every
   * `SAMPLE_EVERY_MS`. Only a pass samples, and a pass has just queried the
   * database, so an idle database is never woken for it.
   */
  async #sample() {
    const now = systemClock.now()
    if (
      this.#sampledAt !== undefined &&
      now - this.#sampledAt < SAMPLE_EVERY_MS
    ) {
      return
    }
    this.#sampledAt = now
    try {
      const { rows } = await this.#client.query<QueueStatsRow>(QUEUE_STATS)
      this.metrics.sampled(
        rows.map((row) => ({
          eventName: row.event_name,
          status: row.status,
          count: Number(row.count),
          lagMs: row.lag_ms === null ? null : Math.max(0, Number(row.lag_ms)),
        }))
      )
    } catch (error) {
      this.options.logger.warn(
        `Event bus: failed to sample the queue: ${errorMessage(error)}`
      )
    }
  }

  async #nextDueAt(): Promise<Date | null> {
    const { rows } = await this.#client.query<{ at: Date | null }>(NEXT_DUE_AT)
    if (!rows[0]?.at) {
      // Nothing pending: the queue's depth is known without sampling.
      this.metrics.drained()
      return null
    }
    return new Date(rows[0].at)
  }

  async #handle(row: MessageRow) {
    const { owner, logger } = this.options

    // `deliveries` counts this claim. Each earlier delivery that recorded
    // nothing had its lease expire.
    const expiredLeases = row.deliveries - 1 - row.attempts
    if (expiredLeases >= MAX_CRASH_REDELIVERIES) {
      logger.error(
        `Event bus: ${row.event_name} (${row.id}) is dead: its lease expired ${expiredLeases} times without its delivery finishing`
      )
      this.metrics.dead(row.event_name)
      await this.#endHead(row, MARK_DEAD, [
        row.id,
        owner,
        `The lease expired ${expiredLeases} times without the delivery finishing`,
      ])
      return
    }

    const completed = new Set(row.completed_subscriber_ids ?? [])
    const subscribers = this.options
      .subscribersOf(row.event_name)
      .filter(({ id }) => id && !completed.has(id))
    const event = this.options.toEvent(row)
    const errors: string[] = []

    await Promise.all(
      subscribers.map(async ({ id, subscriber }) => {
        const startedAt = systemClock.now()
        const ran = (outcome: "success" | "failure") =>
          this.metrics.delivered(
            row.event_name,
            id,
            outcome,
            systemClock.now() - startedAt
          )
        try {
          await this.#runWithTimeout(() => subscriber(event))
          completed.add(id)
          ran("success")
        } catch (error) {
          ran("failure")
          logger.warn(
            `An error occurred while processing ${row.event_name} in subscriber ${id}: ${errorMessage(error)}`
          )
          errors.push(`${id}: ${errorMessage(error)}`)
        }
      })
    )

    if (!errors.length) {
      await this.#endHead(row, DELETE_DELIVERED, [row.id, owner])
      return
    }

    const attempts = row.attempts + 1
    const dead = attempts >= row.max_attempts
    const delayMs = dead
      ? 0
      : backoffDelayMs(row.backoff as EventBusBackoff | null, row.attempts)
    if (dead) {
      this.metrics.dead(row.event_name)
      logger.error(
        `Event bus: ${row.event_name} (${row.id}) failed ${attempts} of ${row.max_attempts} attempts and is kept as a dead letter`
      )
    } else {
      logger.warn(
        `One or more subscribers of ${row.event_name} failed. Retrying in ${delayMs}ms (attempt ${attempts} of ${row.max_attempts})`
      )
    }
    const params = [
      row.id,
      owner,
      JSON.stringify([...completed]),
      dead,
      Math.round(delayMs),
      errors.join("\n").slice(0, MAX_ERROR_LENGTH),
    ]
    if (dead) {
      await this.#endHead(row, RECORD_FAILURE, params)
    } else {
      // A retry stays its key's head, so the key waits for it.
      await this.#client.query(RECORD_FAILURE, params)
    }
  }

  /**
   * Runs a statement that deletes the row or makes it dead. A row with an
   * ordering key is its key's head, so the next row of the key is promoted
   * with it, in one transaction.
   */
  async #endHead(row: MessageRow, statement: string, params: unknown[]) {
    const key = row.ordering_key
    if (!key) {
      await this.#client.query(statement, params)
      return
    }
    const { promoted } = await withOrderingKeys(
      this.#transaction,
      [key],
      (client) => client.query(statement, params)
    )
    if (promoted) {
      this.wake()
    }
  }

  /**
   * A subscriber that outlives the timeout fails the attempt. It can't be
   * cancelled, so it keeps running in the background.
   */
  async #runWithTimeout(run: () => Promise<unknown>) {
    const timeoutMs = this.options.subscriberTimeoutMs
    let timer: NodeJS.Timeout | undefined
    try {
      await Promise.race([
        Promise.resolve().then(run),
        new Promise((_, reject) => {
          timer = setTimeout(
            () =>
              reject(new Error(`Subscriber timed out after ${timeoutMs}ms`)),
            timeoutMs
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
