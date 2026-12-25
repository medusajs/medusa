import type { EventBusTypes, Logger } from "@medusajs/framework/types"
import {
  PeriodicTasks,
  PollingLoop,
  retryDelayMs,
  systemClock,
  waitAtMost,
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
  EXTEND_LEASE,
  KEEP_AND_CLAIM_NEXT,
  KEEP_DELIVERED,
  MARK_DEAD,
  MessageRow,
  NEXT_DUE_AT,
  PURGE_BATCH_SIZE,
  PURGE_DEAD,
  PURGE_DELIVERED,
  PURGE_EXPIRED_GROUPS,
  DEAD_STATS,
  PENDING_STATS,
  QueueStatsRow,
  RECORD_FAILURE,
  RELEASE_HELD,
  SAMPLE_LOCK,
  SAMPLE_TIMEOUT,
  STRANDED_KEYS,
  QUEUED_STATS,
} from "./sql"
import {
  OrderingLockTimeoutError,
  promoteHeads,
  Transaction,
  withOrderingKeys,
} from "./ordering"
import { EventBusMetrics, QueueStatus } from "./metrics"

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
// Retention is set in minutes, so delivered rows can't wait for the hourly purge.
const PURGE_DELIVERED_EVERY_MS = 5 * 60 * 1000
// Often, since a stranded key delivers nothing until it is repaired.
const REPAIR_EVERY_MS = 60 * 1000
// How long the end of a keyed head waits for its key's lock on a connection.
// The dispatcher pool has few, so past this it tries again without holding one.
const LOCK_TIMEOUT_MS = 1_000
const LOCK_RETRY = { baseDelayMs: 250, maxDelayMs: 5_000 }
// How soon a failed lease renewal is tried again.
const RENEW_RETRY_MS = 1_000
// How long shutdown waits for held heads to record their failed attempt.
const END_HOLDS_MS = 3_000
// In idle mode, how long maintenance may wait for the database to be in use.
const IDLE_MAINTENANCE_MS = 12 * 60 * 60 * 1000
// How often a pass also samples the queue for the depth and lag metrics:
// pending rows often, queued rows and dead letters, which can be many, less
// often.
const PENDING_SAMPLE_EVERY_MS = 15_000
const BACKLOG_SAMPLE_EVERY_MS = 5 * 60 * 1000
const SAMPLES: Record<QueueStatus, { sql: string; everyMs: number }> = {
  pending: { sql: PENDING_STATS, everyMs: PENDING_SAMPLE_EVERY_MS },
  queued: { sql: QUEUED_STATS, everyMs: BACKLOG_SAMPLE_EVERY_MS },
  dead: { sql: DEAD_STATS, everyMs: BACKLOG_SAMPLE_EVERY_MS },
}
// Under the dispatcher pool's 2s acquire wait, so a slow sample doesn't fail
// the statements queued behind it.
const SAMPLE_TIMEOUT_MS = 1_000
const MAX_ERROR_LENGTH = 4000
const MAX_SUBSCRIBER_ERROR_LENGTH = 2000

// The metrics label of subscribers registered without a `subscriberId`, whose
// generated ids differ per process.
const ANONYMOUS_SUBSCRIBER = "anonymous"

type SubscriberError = EventBusTypes.EventSubscriberErrorDTO & { id: string }

export type DispatcherOptions = {
  client: SqlClient
  /**
   * Defaults to the system clock. Tests pass a fake one.
   */
  clock?: Clock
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
  /**
   * Called when a pass claimed as many events as this instance had room for,
   * so others may be due: another instance can be woken to take them.
   */
  onBacklog?: () => void
  /**
   * Runs a queue sample in a transaction on `client`'s database.
   */
  sampleIn<T>(run: (client: SqlClient) => Promise<T>): Promise<T>
  subscriberTimeoutMs: number
  /**
   * The longest a keyed head waits for its timed-out subscribers to return.
   * Without it, until they do or the dispatcher stops.
   */
  orderingHoldTimeoutMs?: number
  /**
   * The longest a statement waits for a connection, so the final write of a
   * delivery lands before its lease ends.
   */
  acquireTimeoutMs?: number
  deadLetterRetentionDays: number
  /**
   * How many minutes delivered events are kept. 0 deletes them once delivered.
   */
  deliveredRetentionMinutes: number
  subscribersOf(eventName: string): EventBusTypes.SubscriberDescriptor[]
  toEvent(row: MessageRow): EventBusTypes.Event<unknown>
}

/**
 * Claims due messages, runs the subscribers that have not succeeded yet, and
 * deletes each message, keeps it for its retention or schedules its retry.
 * Polling alone delivers everything; `wake` only shortens the wait.
 */
export class Dispatcher {
  readonly #loop: PollingLoop
  readonly #periodic: PeriodicTasks
  readonly #leaseMs: number
  readonly #clock: Clock
  readonly #client: SqlClient
  readonly #transaction: Transaction
  readonly #idle: boolean
  readonly metrics = new EventBusMetrics()
  // When each kind of sample was last taken.
  readonly #sampledAt: Record<QueueStatus, number> = {
    pending: -Infinity,
    queued: -Infinity,
    dead: -Infinity,
  }
  #sampling = false
  #trailingSample: unknown
  // Whether the next pass answers a wake, which reached only this instance.
  #woken = false
  // Counts look-aheads that found nothing pending, so a sample that started
  // before one doesn't restore the old depth.
  #drains = 0
  // Events with a timed-out subscriber still running. Each takes a slot, so
  // an event whose subscribers always hang can't pile up past `concurrency`.
  #timedOut = 0
  // Keyed heads waiting for a timed-out subscriber to return. Their delivery
  // is still in flight, so it holds their slot.
  #settling = 0
  // Heads being held, until their outcome is written.
  readonly #holds = new Set<Promise<unknown>>()
  // Ends the waits of `#waitUnlessStopped`.
  readonly #waits = new Set<() => void>()
  #saturated = false
  #stopping = false
  // Set once shutdown's grace is over: held heads are held no longer.
  #endHolds = false
  #handedBack = false

  constructor(private readonly options: DispatcherOptions) {
    this.#leaseMs =
      options.subscriberTimeoutMs +
      LEASE_MARGIN_MS +
      (options.acquireTimeoutMs ?? 0)
    this.#clock = options.clock ?? systemClock
    this.#idle = options.idlePollIntervalMs !== undefined
    const onError = (message: string, error: unknown) =>
      options.logger.error(`Event bus: ${message}: ${errorMessage(error)}`)

    // Every statement marks the database as in use, so idle-mode maintenance
    // runs while it is awake anyway.
    this.#client = this.tracked(options.client)
    this.#transaction = (run) =>
      options.transaction((client) => run(this.tracked(client)))

    this.#loop = new PollingLoop({
      clock: this.#clock,
      pollIntervalMs: () =>
        options.idlePollIntervalMs ?? options.pollIntervalMs,
      capacity: () => this.#capacity(),
      claim: (limit, track) => this.#claim(limit, track),
      nextDueAt: () => this.#nextDueAt(),
      onError,
    })
    this.#periodic = new PeriodicTasks(
      this.#clock,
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

  #capacity() {
    const hung = this.#timedOut + this.#settling
    if (this.options.concurrency - hung > 0) {
      this.#saturated = false
      return this.options.concurrency - this.#timedOut
    }
    if (!this.#saturated) {
      this.#saturated = true
      this.options.logger.error(
        `Event bus: ${hung} event(s) with timed-out subscribers that are still running hold every delivery slot; this instance delivers nothing until they return`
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
        whenActive: true,
        run: () => this.purgeDeadLetters(),
      },
      {
        // Also without retention: rows are left from when it was on.
        name: "purge-delivered",
        everyMs: PURGE_DELIVERED_EVERY_MS,
        whenActive: true,
        run: () => this.purgeDelivered(),
      },
      {
        name: "purge-expired-groups",
        everyMs: PURGE_EVERY_MS,
        whenActive: true,
        run: () => this.purgeExpiredGroups(),
      },
      {
        name: "promote-stranded-keys",
        everyMs: REPAIR_EVERY_MS,
        whenActive: true,
        run: () => this.promoteStrandedKeys(),
      },
    ])
  }

  /**
   * Stops claiming and waits up to `graceMs` for deliveries in progress. Rows
   * still held after that are handed back, due at once, so another instance
   * delivers them without waiting for the lease and the shutdown doesn't
   * count as a crash. A keyed head held for a timed-out subscriber records
   * its failed attempt first, so a subscriber that never returns can't keep
   * its event from becoming a dead letter.
   */
  async stop(graceMs: number) {
    this.#stopping = true
    this.#cancelTrailingSample()
    await Promise.all([this.#loop.stop(graceMs), this.#periodic.stop()])
    this.metrics.close()
    if (!this.#loop.inflight) {
      return
    }
    this.#endHolds = true
    this.#waits.forEach((end) => end())
    if (this.#holds.size) {
      await waitAtMost(
        this.#clock,
        Promise.allSettled([...this.#holds]),
        END_HOLDS_MS
      )
    }
    // The pool is released after this, so deliveries still running can't
    // write. Their rows are handed back here instead.
    this.#handedBack = true
    this.#waits.forEach((end) => end())
    let rowCount = 0
    try {
      ;({ rowCount } = await this.#client.query(RELEASE_HELD, [
        this.options.owner,
      ]))
    } catch (error) {
      this.options.logger.error(
        `Event bus: failed to hand back events at shutdown, they are delivered again when their lease expires: ${errorMessage(error)}`
      )
    }
    if (rowCount) {
      this.options.logger.warn(
        `Event bus: handed back ${rowCount} event(s) still being delivered at shutdown; their subscribers may run again`
      )
    }
  }

  /**
   * Looks for due events now. A pass a wake causes reports a backlog however
   * few slots it filled: no other instance knows about the rest.
   */
  wake() {
    this.#woken = true
    this.#loop.wake()
  }

  /**
   * Whether a pass could claim an event now.
   */
  hasCapacity() {
    return !this.#stopping && this.#capacity() - this.#loop.inflight > 0
  }

  /**
   * Deletes dead letters past their retention, in batches.
   */
  async purgeDeadLetters() {
    await this.#purge(PURGE_DEAD, [this.options.deadLetterRetentionDays])
  }

  /**
   * Deletes delivered events past their retention, in batches. Its statements
   * don't count as activity, or running often would keep an idle database
   * awake.
   */
  async purgeDelivered() {
    await this.#purge(
      PURGE_DELIVERED,
      [this.options.deliveredRetentionMinutes],
      this.options.client
    )
  }

  /**
   * Deletes grouped events whose group was never released or cleared, in
   * batches.
   */
  async purgeExpiredGroups() {
    await this.#purge(PURGE_EXPIRED_GROUPS)
  }

  /**
   * Gives a head to every ordering key that has queued rows but none
   * pending: one whose head an instance without ordering keys delivered during
   * a rolling deploy, or that was deleted by hand. Its statements don't count
   * as activity, or running every minute would keep an idle database awake.
   */
  async promoteStrandedKeys() {
    const { rows } = await this.options.client.query<{ key: string }>(
      STRANDED_KEYS
    )
    if (!rows.length) {
      return
    }
    const promoted = await promoteHeads(
      this.options.transaction,
      rows.map(({ key }) => key)
    )
    if (promoted) {
      this.wake()
    }
  }

  async #purge(
    statement: string,
    params: unknown[] = [],
    client = this.#client
  ) {
    let deleted = PURGE_BATCH_SIZE
    while (deleted === PURGE_BATCH_SIZE) {
      deleted = (await client.query(statement, params)).rowCount
    }
  }

  async #claim(
    limit: number,
    track: (task: Promise<void>, description: string) => void
  ): Promise<number> {
    const woken = this.#woken
    this.#woken = false
    const { rows } = await this.#client
      .query<MessageRow>(CLAIM_MESSAGES, [
        this.options.owner,
        this.#leaseMs,
        limit,
      ])
      .catch((error) => {
        this.#woken ||= woken
        throw error
      })
    for (const row of rows) {
      track(this.#handle(row), `event ${row.event_name} (${row.id})`)
    }
    // Refilling one freed slot under steady load would otherwise wake another
    // instance per delivery, so a pass no wake caused must have filled most
    // slots.
    if (
      rows.length > 0 &&
      rows.length === limit &&
      (woken || limit * 2 > this.#capacity())
    ) {
      this.options.onBacklog?.()
    }
    // Not awaited, so the next claim doesn't wait for it.
    void this.#sample()
    return rows.length
  }

  /**
   * Samples the queue for the depth and lag metrics, pending rows at most
   * every `PENDING_SAMPLE_EVERY_MS`, queued rows and dead letters every
   * `BACKLOG_SAMPLE_EVERY_MS`. A claim samples, a pass's or a delivery's, and
   * has just queried the database, so an idle database is never woken for it.
   * While another instance samples, this one skips its turn, and a sample is
   * cut off after `SAMPLE_TIMEOUT_MS`.
   */
  async #sample() {
    const now = this.#clock.now()
    const due = (Object.keys(SAMPLES) as QueueStatus[]).filter(
      (status) => now - this.#sampledAt[status] >= SAMPLES[status].everyMs
    )
    if (this.#stopping) {
      return
    }
    if (this.#sampling || !due.includes("pending")) {
      this.#sampleLater()
    }
    if (this.#sampling || !due.length) {
      return
    }
    this.#sampling = true
    try {
      for (const status of due) {
        this.#sampledAt[status] = now
        const drains = this.#drains
        const rows = await this.#sampleRows(SAMPLES[status].sql)
        if (status === "pending" && drains !== this.#drains) {
          continue
        }
        if (!rows) {
          this.#sampleLater()
          continue
        }
        this.metrics.sampled(
          status,
          rows.map((row) => ({
            eventName: row.event_name,
            status,
            count: Number(row.count),
            lagMs:
              row.lag_ms === null || row.lag_ms === undefined
                ? null
                : Math.max(0, Number(row.lag_ms)),
          }))
        )
      }
    } catch (error) {
      // A sample still running at shutdown fails when the pool closes.
      if (this.#stopping) {
        return
      }
      this.options.logger.warn(
        `Event bus: failed to sample the queue: ${errorMessage(error)}`
      )
    } finally {
      this.#sampling = false
    }
  }

  /**
   * In idle mode the next pass may be hours away, and the gauges would report
   * a finished burst until then. One more sample follows, soon enough after
   * the last query not to keep the database awake.
   */
  #sampleLater() {
    if (!this.#idle || this.#stopping || this.#trailingSample !== undefined) {
      return
    }
    const elapsed = this.#clock.now() - this.#sampledAt.pending
    this.#trailingSample = this.#clock.setTimeout(
      () => {
        this.#trailingSample = undefined
        void this.#sample()
      },
      Math.max(0, PENDING_SAMPLE_EVERY_MS - elapsed)
    )
    ;(this.#trailingSample as { unref?: () => void }).unref?.()
  }

  #cancelTrailingSample() {
    this.#clock.clearTimeout(this.#trailingSample)
    this.#trailingSample = undefined
  }

  /**
   * Null when another instance is sampling.
   */
  async #sampleRows(statement: string): Promise<QueueStatsRow[] | null> {
    return await this.#transaction(async (client) => {
      const { rows } = await client.query<{ locked: boolean }>(SAMPLE_LOCK)
      if (!rows[0]?.locked) {
        return null
      }
      await client.query(SAMPLE_TIMEOUT, [String(SAMPLE_TIMEOUT_MS)])
      return (await client.query<QueueStatsRow>(statement)).rows
    })
  }

  async #nextDueAt(): Promise<Date | null> {
    const { rows } = await this.#client.query<{ at: Date | null }>(NEXT_DUE_AT)
    if (!rows[0]?.at) {
      // Nothing pending: the queue's depth is known without sampling.
      this.#drains++
      this.#cancelTrailingSample()
      this.metrics.drained()
      return null
    }
    return new Date(rows[0].at)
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
    const { owner } = this.options

    // `deliveries` counts this claim. Each earlier delivery that recorded
    // nothing had its lease expire.
    const expiredLeases = row.deliveries - 1 - row.attempts
    if (expiredLeases >= MAX_CRASH_REDELIVERIES) {
      this.options.logger.error(
        `Event bus: ${row.event_name} (${row.id}) is dead: its lease expired ${expiredLeases} times without its delivery finishing`
      )
      this.metrics.dead(row.event_name)
      await this.#write(
        row,
        MARK_DEAD,
        [
          row.id,
          owner,
          `The lease expired ${expiredLeases} times without the delivery finishing`,
        ],
        true
      )
      return
    }

    const completed = new Set(row.completed_subscriber_ids)
    const subscribers = this.options
      .subscribersOf(row.event_name)
      .filter(({ id }) => !completed.has(id))
    const event = this.options.toEvent(row)
    const errors = new Map<string, SubscriberError>()
    const stillRunning = new Map<string, Promise<unknown>>()

    await Promise.all(
      subscribers.map(async ({ id, subscriber, generatedId }) => {
        const startedAt = this.#clock.now()
        const ran = (outcome: "success" | "failure") =>
          this.metrics.delivered(
            row.event_name,
            generatedId ? ANONYMOUS_SUBSCRIBER : id,
            outcome,
            this.#clock.now() - startedAt
          )
        try {
          await this.#runWithTimeout(
            () => subscriber(event),
            (running) => stillRunning.set(id, running)
          )
          completed.add(id)
          ran("success")
        } catch (error) {
          ran("failure")
          this.options.logger.warn(
            `An error occurred while processing ${row.event_name} in subscriber ${id}: ${errorMessage(error)}`
          )
          errors.set(id, {
            id,
            subscriber_id: generatedId ? null : id,
            message: storableText(errorMessage(error)),
            stack:
              error instanceof Error && error.stack
                ? storableText(String(error.stack))
                : null,
          })
        }
      })
    )
    if (!row.ordering_key || !stillRunning.size) {
      this.#holdSlotUntilSettled([...stillRunning.values()])
      return await this.#finish(row, completed, errors)
    }
    // The key's next event can't start before this one's subscribers return.
    // One that succeeds late has succeeded: it isn't run again.
    const running = [...stillRunning].map(([id, subscriber]) =>
      subscriber.then(
        () => {
          completed.add(id)
          errors.delete(id)
        },
        () => {}
      )
    )
    const held = this.#holdHeadUntilSettled(row, running).then(() =>
      this.#finish(row, completed, errors)
    )
    this.#holds.add(held)
    try {
      return await held
    } finally {
      this.#holds.delete(held)
    }
  }

  /**
   * Writes a delivery's outcome. Returns the row claimed in its place, if any.
   */
  async #finish(
    row: MessageRow,
    completed: Set<string>,
    errors: Map<string, SubscriberError>
  ): Promise<MessageRow | undefined> {
    const { owner, logger } = this.options
    if (!errors.size) {
      const kept =
        this.options.deliveredRetentionMinutes > 0 && !row.delete_on_delivery
          ? [JSON.stringify([...completed])]
          : null
      // A keyed row is finished under its key's lock, so it can't claim.
      if (!row.ordering_key && this.#canTakeNext()) {
        return await this.#finishAndClaimNext(
          row,
          kept ? KEEP_AND_CLAIM_NEXT : DELETE_AND_CLAIM_NEXT,
          [row.id, owner, this.#leaseMs, ...(kept ?? [])]
        )
      }
      await this.#write(
        row,
        kept ? KEEP_DELIVERED : DELETE_DELIVERED,
        [row.id, owner, ...(kept ?? [])],
        true
      )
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
    // A retry stays its key's head, so the key waits for it.
    await this.#write(
      row,
      RECORD_FAILURE,
      [
        row.id,
        owner,
        JSON.stringify([...completed]),
        dead,
        Math.round(delayMs),
        [...errors.values()]
          .map(({ id, message }) => `${id}: ${message}`)
          .join("\n")
          .slice(0, MAX_ERROR_LENGTH),
        JSON.stringify(
          [...errors.values()].map(({ id: _id, ...error }) => error)
        ),
      ],
      dead
    )
    return undefined
  }

  /**
   * Whether the slot of a delivery that just finished may take another row:
   * not while stopping, nor once hung subscribers took the slot.
   */
  #canTakeNext() {
    return !this.#stopping && this.#capacity() - this.#loop.inflight >= 0
  }

  async #finishAndClaimNext(row: MessageRow, sql: string, params: unknown[]) {
    const { rows } = await this.#client.query<{
      finished: number
      next: MessageRow | null
    }>(sql, params)
    if (!rows[0]?.finished) {
      this.#leaseLost(row)
    }
    const next = rows[0]?.next ?? undefined
    if (next) {
      void this.#sample()
    }
    return next
  }

  #leaseLost(row: MessageRow) {
    this.options.logger.warn(
      `Event bus: ${row.event_name} (${row.id}) was no longer held by this instance when its delivery finished; its subscribers may run again`
    )
  }

  /**
   * Runs a write that only the row's owner may make. None matching means the
   * lease expired, or was handed back at shutdown, and another dispatcher may
   * deliver the row again. A write that deletes the row, keeps it as delivered
   * or makes it dead (`endsHead`) ends a keyed row's turn as its key's head, so
   * the key's next row is promoted with it, in one transaction.
   */
  async #write(
    row: MessageRow,
    sql: string,
    params: unknown[],
    endsHead: boolean
  ) {
    if (this.#handedBack) {
      this.options.logger.debug(
        `Event bus: ${row.event_name} (${row.id}) finished after it was handed back at shutdown`
      )
      return
    }
    let rowCount: number
    if (endsHead && row.ordering_key) {
      const ended = await this.#endHead(row, row.ordering_key, sql, params)
      if (ended === undefined) {
        return
      }
      rowCount = ended
    } else {
      ;({ rowCount } = await this.#client.query(sql, params))
    }
    if (!rowCount) {
      this.#leaseLost(row)
    }
  }

  /**
   * Ends a head under its key's lock. While the lock is taken, tries again
   * without holding a connection in between, and keeps the lease. Returns how
   * many rows were written, or undefined if the row was handed back instead.
   */
  async #endHead(
    row: MessageRow,
    key: string,
    sql: string,
    params: unknown[]
  ): Promise<number | undefined> {
    for (let attempt = 0; !this.#handedBack; attempt++) {
      try {
        const { result, promoted } = await withOrderingKeys(
          this.#transaction,
          [key],
          LOCK_TIMEOUT_MS,
          (client) => client.query(sql, params)
        )
        if (promoted) {
          // Not `wake`: the slot this delivery frees takes the promoted row,
          // so no other instance is needed for it.
          this.#loop.wake()
        }
        return result.rowCount
      } catch (error) {
        if (!(error instanceof OrderingLockTimeoutError)) {
          throw error
        }
        if (!attempt) {
          this.options.logger.warn(
            `Event bus: the lock of ordering key ${key} is taken, so ${row.event_name} (${row.id}) can't be finished yet; trying again until it is free`
          )
        }
      }
      if ((await this.#extendLease(row)) === false) {
        return 0
      }
      await this.#waitUnlessStopped(
        retryDelayMs(LOCK_RETRY, attempt),
        () => this.#handedBack
      )
    }
    return undefined
  }

  /**
   * False when the lease was lost, undefined when renewing it failed.
   */
  async #extendLease(row: MessageRow): Promise<boolean | undefined> {
    try {
      const { rowCount } = await this.#client.query(EXTEND_LEASE, [
        row.id,
        this.options.owner,
        this.#leaseMs,
      ])
      return rowCount > 0
    } catch (error) {
      this.options.logger.warn(
        `Event bus: failed to renew the lease of ${row.event_name} (${row.id}): ${errorMessage(error)}`
      )
      return undefined
    }
  }

  /**
   * Resolves after `ms`, when `settled` does, or when shutdown ends the waits
   * that `stopped` tells apart.
   */
  async #waitUnlessStopped(
    ms: number,
    stopped: () => boolean,
    settled?: Promise<unknown>
  ) {
    if (stopped()) {
      return
    }
    await new Promise<void>((resolve) => {
      const end = () => {
        this.#clock.clearTimeout(handle)
        this.#waits.delete(onStop)
        resolve()
      }
      const onStop = () => {
        if (stopped()) {
          end()
        }
      }
      const handle = this.#clock.setTimeout(end, ms)
      this.#waits.add(onStop)
      void settled?.then(end)
    })
  }

  /**
   * Waits for a keyed head's timed-out subscribers to return, renewing its
   * lease meanwhile so no one claims it again. Stops early if the lease is
   * lost, at shutdown, or after `orderingHoldTimeoutMs`.
   */
  async #holdHeadUntilSettled(row: MessageRow, running: Promise<unknown>[]) {
    let done = false
    const settled = Promise.all(running).then(() => {
      done = true
    })
    const holdMs = this.options.orderingHoldTimeoutMs ?? Infinity
    const until = this.#clock.now() + holdMs
    this.#settling++
    try {
      while (!done && !this.#endHolds) {
        const left = until - this.#clock.now()
        if (left <= 0) {
          this.options.logger.error(
            `Event bus: a timed-out subscriber of ${row.event_name} (${row.id}) still runs after ${holdMs}ms (orderingHoldTimeoutMs); its ordering key continues without it, so the key's events may overlap`
          )
          this.#holdSlotUntilSettled(running)
          return
        }
        const renewed = await this.#extendLease(row)
        if (renewed === false) {
          return
        }
        await this.#waitUnlessStopped(
          Math.min(renewed ? this.#leaseMs / 2 : RENEW_RETRY_MS, left),
          () => this.#endHolds,
          settled
        )
      }
    } finally {
      this.#settling--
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
   * cancelled, so it keeps running in the background, passed to `onTimeout`.
   */
  async #runWithTimeout(
    run: () => Promise<unknown>,
    onTimeout: (running: Promise<unknown>) => void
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
        onTimeout(running)
      }
    }
  }
}

/**
 * jsonb rejects a NUL, and half of a character that truncating cut in two,
 * which would lose the whole write.
 */
function storableText(text: string) {
  return Buffer.from(
    text.slice(0, MAX_SUBSCRIBER_ERROR_LENGTH).replaceAll("\0", "")
  ).toString()
}

function errorMessage(error: unknown) {
  return String(error instanceof Error ? error.message : error)
}
