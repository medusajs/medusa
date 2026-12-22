import type { Clock } from "@medusajs/framework/utils/distributed-dispatcher"
import { Dispatcher } from "../dispatcher"
import {
  CLAIM_MESSAGES,
  DEAD_STATS,
  DELETE_AND_CLAIM_NEXT,
  DELETE_DELIVERED,
  MARK_DEAD,
  MessageRow,
  NEXT_DUE_AT,
  PENDING_STATS,
  PURGE_BATCH_SIZE,
  PURGE_DEAD,
  RECORD_FAILURE,
  RELEASE_HELD,
  SAMPLE_LOCK,
  SAMPLE_TIMEOUT,
} from "../sql"

/**
 * A clock whose timers fire only when the test advances it.
 */
function fakeClock() {
  let now = 0
  let nextId = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const clock: Clock & { advance(ms: number): void } = {
    now: () => now,
    setTimeout(fn, ms) {
      const id = ++nextId
      timers.set(id, { at: now + Math.max(ms, 0), fn })
      return id
    },
    clearTimeout(handle) {
      timers.delete(handle as number)
    },
    advance(ms) {
      now += ms
      for (const [id, timer] of [...timers].sort(
        ([, a], [, b]) => a.at - b.at
      )) {
        if (timer.at <= now && timers.delete(id)) {
          timer.fn()
        }
      }
    },
  }
  return clock
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

/**
 * Lets the dispatcher run until nothing more can happen without the clock.
 * Only for asserting that something did not happen; otherwise use `until`.
 */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await tick()
  }
}

async function until(condition: () => boolean) {
  for (let i = 0; i < 1000; i++) {
    if (condition()) {
      return
    }
    await tick()
  }
  throw new Error("Timed out waiting for the condition")
}

const row = (overrides: Partial<MessageRow> = {}): MessageRow => ({
  id: "evbus_1",
  event_name: "order.placed",
  data: {},
  metadata: null,
  max_attempts: 1,
  backoff: null,
  attempts: 0,
  deliveries: 1,
  completed_subscriber_ids: [],
  ...overrides,
})

type Subscriber = (event: unknown) => Promise<void>

function setup({
  rows = [] as MessageRow[],
  subscribers = {} as Record<string, Subscriber>,
  concurrency = 10,
  writeRowCount = 1,
  purgeRowCounts = [] as number[],
  claimError = undefined as Error | undefined,
  idlePollIntervalMs = undefined as number | undefined,
  onBacklog = undefined as (() => void) | undefined,
  // When the next pending row is due, in clock time, or null for none.
  nextDueAt = (): number | null => null,
  statsHang = false,
  sampleLocked = true,
  pendingStats = (): unknown[] | Promise<unknown[]> => [],
  generatedIds = [] as string[],
  logActivity = false,
} = {}) {
  const pending = [...rows]
  const queries: { sql: string; params: unknown[] }[] = []
  const claims: number[] = []
  const client = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params })
      if (sql === CLAIM_MESSAGES) {
        claims.push(params[2] as number)
        if (claimError) {
          throw claimError
        }
        const claimed = pending.splice(0, params[2] as number)
        return { rows: claimed, rowCount: claimed.length }
      }
      if (sql === DELETE_AND_CLAIM_NEXT) {
        const [next] = pending.splice(0, 1)
        return {
          rows: [{ deleted: writeRowCount, next: next ?? null }],
          rowCount: 1,
        }
      }
      if (sql === NEXT_DUE_AT) {
        const at = nextDueAt()
        return {
          rows: [{ at: at === null ? null : new Date(at) }],
          rowCount: 1,
        }
      }
      if (sql === PENDING_STATS) {
        if (statsHang) {
          return new Promise<never>(() => {})
        }
        const stats = await pendingStats()
        return { rows: stats, rowCount: stats.length }
      }
      if (sql === SAMPLE_LOCK) {
        return { rows: [{ locked: sampleLocked }], rowCount: 1 }
      }
      if (sql === PURGE_DEAD) {
        return { rows: [], rowCount: purgeRowCounts.shift() ?? 0 }
      }
      return { rows: [], rowCount: writeRowCount }
    },
  }
  const logger = {
    warn: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  }
  const writeActivity = jest.fn()
  const clock = fakeClock()
  const dispatcher = new Dispatcher({
    client: client as never,
    clock,
    owner: "evbus_owner",
    logger: logger as never,
    concurrency,
    pollIntervalMs: 60_000,
    idlePollIntervalMs,
    onBacklog,
    sampleIn: (run) => run(client as never),
    subscriberTimeoutMs: 500,
    deadLetterRetentionDays: 30,
    writeActivity: logActivity ? writeActivity : undefined,
    subscribersOf: () =>
      Object.entries(subscribers).map(([id, subscriber]) => ({
        id,
        subscriber,
        generatedId: generatedIds.includes(id),
      })),
    toEvent: (message) => ({ name: message.event_name, data: message.data }),
  })
  // A delivered row is deleted by the statement that claims the next.
  const written = (sql: string) =>
    queries
      .filter(
        (query) =>
          query.sql === sql ||
          (sql === DELETE_DELIVERED && query.sql === DELETE_AND_CLAIM_NEXT)
      )
      .map((query) =>
        query.sql === DELETE_AND_CLAIM_NEXT
          ? query.params.slice(0, 2)
          : query.params
      )
  return {
    dispatcher,
    clock,
    logger,
    writeActivity,
    claims,
    written,
    pending,
    queries,
  }
}

describe("Dispatcher", () => {
  it("deletes a delivered event", async () => {
    const delivered = jest.fn(async () => undefined)
    const { dispatcher, written } = setup({
      rows: [row()],
      subscribers: { a: delivered },
    })

    dispatcher.start()
    await until(() => written(DELETE_DELIVERED).length === 1)

    expect(delivered).toHaveBeenCalledTimes(1)
    expect(written(DELETE_DELIVERED)).toEqual([["evbus_1", "evbus_owner"]])
    await dispatcher.stop(0)
  })

  it("deletes a delivered event and claims the next for its slot in one statement", async () => {
    const delivered: unknown[] = []
    const { dispatcher, queries } = setup({
      rows: [
        row({ id: "a", data: "a" }),
        row({ id: "b", data: "b" }),
        row({ id: "c", data: "c" }),
      ],
      concurrency: 1,
      subscribers: {
        s: async (event: any) => {
          delivered.push(event.data)
        },
      },
    })

    dispatcher.start()
    await until(() => delivered.length === 3)
    await dispatcher.stop(0)

    expect(delivered).toEqual(["a", "b", "c"])
    // The pass claimed only the first; each delivery claimed the next.
    const statements = queries
      .filter(({ sql }) =>
        [CLAIM_MESSAGES, DELETE_AND_CLAIM_NEXT, DELETE_DELIVERED].includes(sql)
      )
      .map(({ sql, params }) => [sql, params[0]])
    expect(statements.slice(0, 4)).toEqual([
      [CLAIM_MESSAGES, "evbus_owner"],
      [DELETE_AND_CLAIM_NEXT, "a"],
      [DELETE_AND_CLAIM_NEXT, "b"],
      [DELETE_AND_CLAIM_NEXT, "c"],
    ])
    expect(
      queries.find(({ sql }) => sql === DELETE_AND_CLAIM_NEXT)?.params
    ).toEqual(["a", "evbus_owner", 10_500])
  })

  it("claims nothing in place of an event delivered while stopping", async () => {
    let finish!: () => void
    const { dispatcher, queries, pending } = setup({
      rows: [row({ id: "a" }), row({ id: "b" })],
      concurrency: 1,
      subscribers: {
        s: () => new Promise<void>((resolve) => (finish = resolve)),
      },
    })

    dispatcher.start()
    await until(() => finish !== undefined)
    const stopped = dispatcher.stop(10_000)
    finish()
    await stopped

    expect(
      queries.filter(({ sql }) => sql === DELETE_DELIVERED).map((q) => q.params)
    ).toEqual([["a", "evbus_owner"]])
    expect(queries.some(({ sql }) => sql === DELETE_AND_CLAIM_NEXT)).toBe(false)
    expect(pending.map(({ id }) => id)).toEqual(["b"])
  })

  it("runs only the subscribers that have not succeeded", async () => {
    const done = jest.fn(async () => undefined)
    const pending = jest.fn(async () => undefined)
    const { dispatcher, written } = setup({
      rows: [row({ completed_subscriber_ids: ["done"] })],
      subscribers: { done, pending },
    })

    dispatcher.start()
    await until(() => written(DELETE_DELIVERED).length === 1)

    expect(done).not.toHaveBeenCalled()
    expect(pending).toHaveBeenCalledTimes(1)
    await dispatcher.stop(0)
  })

  it("schedules the retry with the exponential backoff of its attempt", async () => {
    const fails = jest.fn(async () => {
      throw new Error("boom")
    })
    const backoff = { type: "exponential", delay: 300 }
    const { dispatcher, written } = setup({
      rows: [
        row({ id: "first", max_attempts: 3, backoff }),
        row({ id: "second", max_attempts: 3, backoff, attempts: 1 }),
      ],
      subscribers: { fails },
    })

    dispatcher.start()
    await until(() => written(RECORD_FAILURE).length === 2)

    expect(
      written(RECORD_FAILURE).map(([id, , completed, dead, delayMs, error]) => [
        id,
        completed,
        dead,
        delayMs,
        error,
      ])
    ).toEqual([
      ["first", "[]", false, 300, "fails: boom"],
      ["second", "[]", false, 600, "fails: boom"],
    ])
    await dispatcher.stop(0)
  })

  it("makes an event dead on its last failed attempt", async () => {
    const { dispatcher, written } = setup({
      rows: [row({ max_attempts: 2, attempts: 1, deliveries: 2 })],
      subscribers: {
        fails: async () => {
          throw new Error("boom")
        },
      },
    })

    dispatcher.start()
    await until(() => written(RECORD_FAILURE).length === 1)

    expect(written(RECORD_FAILURE)[0][3]).toBe(true)
    await dispatcher.stop(0)
  })

  it("fails an attempt whose subscriber times out, and keeps its slot until it returns", async () => {
    let finish!: () => void
    const hangs = jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    )
    const { dispatcher, clock, claims, written, pending } = setup({
      rows: [row()],
      subscribers: { hangs },
      concurrency: 1,
    })

    dispatcher.start()
    await until(() => hangs.mock.calls.length === 1)
    clock.advance(500)
    await until(() => written(RECORD_FAILURE).length === 1)

    expect(written(RECORD_FAILURE)[0][5]).toBe(
      "hangs: Subscriber timed out after 500ms"
    )

    // The timed-out subscriber still runs, so nothing more is claimed.
    pending.push(row({ id: "next" }))
    const before = claims.length
    dispatcher.wake()
    await settle()
    expect(claims.length).toBe(before)

    finish()
    await until(() => hangs.mock.calls.length === 2)
    expect(claims.length).toBeGreaterThan(before)
    finish()
    await dispatcher.stop(0)
  })

  it("takes one slot per event, however many of its subscribers time out", async () => {
    const finishers: (() => void)[] = []
    const hangs = async (event: any) => {
      if (event.name === "hung") {
        await new Promise<void>((resolve) => finishers.push(() => resolve()))
      }
    }
    const delivered = jest.fn(async () => undefined)
    const { dispatcher, clock, written, pending } = setup({
      rows: [row({ id: "hung", event_name: "hung" })],
      subscribers: { a: hangs, b: hangs, c: delivered },
      concurrency: 2,
    })

    dispatcher.start()
    await until(() => finishers.length === 2)
    clock.advance(500)
    await until(() => written(RECORD_FAILURE).length === 1)

    pending.push(row({ id: "next" }))
    dispatcher.wake()
    await until(() => written(DELETE_DELIVERED).length === 1)
    expect(written(DELETE_DELIVERED)).toEqual([["next", "evbus_owner"]])

    finishers.forEach((finish) => finish())
    await dispatcher.stop(0)
  })

  it("logs one error while timed-out subscribers hold every slot", async () => {
    let finish!: () => void
    const hangs = jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    )
    const { dispatcher, clock, logger, written, pending } = setup({
      rows: [row()],
      subscribers: { hangs },
      concurrency: 1,
    })
    const saturated = () =>
      logger.error.mock.calls.filter(([message]) =>
        message.includes("hold every delivery slot")
      ).length

    dispatcher.start()
    await until(() => hangs.mock.calls.length === 1)
    clock.advance(500)
    await until(() => written(RECORD_FAILURE).length === 1)
    dispatcher.wake()
    await until(() => saturated() === 1)

    dispatcher.wake()
    await settle()
    dispatcher.wake()
    await settle()
    expect(saturated()).toBe(1)

    pending.push(row({ id: "next" }))
    finish()
    await until(() => hangs.mock.calls.length === 2)
    clock.advance(500)
    await until(() => written(RECORD_FAILURE).length === 2)
    dispatcher.wake()
    await until(() => saturated() === 2)
    finish()
    await dispatcher.stop(0)
  })

  it("makes an event dead without running it once its lease expired 3 times", async () => {
    const subscriber = jest.fn(async () => undefined)
    const { dispatcher, written } = setup({
      rows: [row({ id: "poison", deliveries: 4 }), row({ deliveries: 3 })],
      subscribers: { subscriber },
    })

    dispatcher.start()
    await until(
      () =>
        written(MARK_DEAD).length === 1 &&
        written(DELETE_DELIVERED).length === 1
    )

    expect(written(MARK_DEAD)).toEqual([
      [
        "poison",
        "evbus_owner",
        "The lease expired 3 times without the delivery finishing",
      ],
    ])
    expect(subscriber).toHaveBeenCalledTimes(1)
    await dispatcher.stop(0)
  })

  it("logs a delivery that finished after its lease was lost", async () => {
    const { dispatcher, logger } = setup({
      rows: [row()],
      subscribers: { a: async () => undefined },
      writeRowCount: 0,
    })

    dispatcher.start()
    await until(() => logger.warn.mock.calls.length > 0)

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("was no longer held by this instance")
    )
    await dispatcher.stop(0)
  })

  it("logs a failed claim and claims again on the next poll", async () => {
    const { dispatcher, clock, logger, claims } = setup({
      claimError: new Error("connection lost"),
    })

    dispatcher.start()
    await until(() => logger.error.mock.calls.length === 1)
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("connection lost")
    )

    const before = claims.length
    clock.advance(60_000)
    await until(() => claims.length > before)
    await dispatcher.stop(0)
  })

  it("purges expired dead letters in batches until a batch is not full", async () => {
    const { dispatcher, written } = setup({
      purgeRowCounts: [PURGE_BATCH_SIZE, 3],
    })

    await dispatcher.purgeDeadLetters()

    expect(written(PURGE_DEAD)).toEqual([[30], [30]])
  })

  it("hands back the events still being delivered when it stops", async () => {
    const { dispatcher, clock, written, logger } = setup({
      rows: [row()],
      subscribers: { hangs: () => new Promise(() => {}) },
    })
    dispatcher.start()
    await settle()

    const stopping = dispatcher.stop(100)
    await settle()
    clock.advance(100)
    await stopping

    expect(written(RELEASE_HELD)).toEqual([["evbus_owner"]])
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("handed back 1 event(s)")
    )
  })

  it("skips the write of a delivery that finishes after it was handed back", async () => {
    let finish!: () => void
    const slow = jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    )
    const { dispatcher, clock, written, logger } = setup({
      rows: [row()],
      subscribers: { slow },
    })
    dispatcher.start()
    await until(() => slow.mock.calls.length === 1)

    const stopping = dispatcher.stop(100)
    await settle()
    clock.advance(100)
    await stopping
    finish()
    await until(() => logger.debug.mock.calls.length === 1)

    expect(written(DELETE_DELIVERED)).toEqual([])
    expect(logger.debug).toHaveBeenCalledWith(
      expect.stringContaining("finished after it was handed back")
    )
  })

  it("has capacity only with a free slot and while not stopping", async () => {
    const { dispatcher } = setup({
      rows: [row()],
      subscribers: { hangs: () => new Promise(() => {}) },
      concurrency: 2,
    })
    expect(dispatcher.hasCapacity()).toBe(true)
    dispatcher.start()
    await settle()
    expect(dispatcher.hasCapacity()).toBe(true)

    const stopping = dispatcher.stop(0)
    expect(dispatcher.hasCapacity()).toBe(false)
    await stopping
  })

  it("has no capacity once every slot is taken", async () => {
    const { dispatcher } = setup({
      rows: [row()],
      subscribers: { hangs: () => new Promise(() => {}) },
      concurrency: 1,
    })
    dispatcher.start()
    await settle()

    expect(dispatcher.hasCapacity()).toBe(false)
    await dispatcher.stop(0)
  })

  it("hands back nothing when no delivery is in progress", async () => {
    const { dispatcher, written } = setup({
      rows: [row()],
      subscribers: { a: async () => undefined },
    })
    dispatcher.start()
    await until(() => written(DELETE_DELIVERED).length === 1)

    await dispatcher.stop(100)

    expect(written(RELEASE_HELD)).toEqual([])
  })

  describe("idle mode", () => {
    const IDLE_MS = 10 * 60 * 1000

    it("polls at the idle interval, not the poll interval", async () => {
      const { dispatcher, clock, claims } = setup({
        idlePollIntervalMs: IDLE_MS,
      })
      dispatcher.start()
      await settle()
      const before = claims.length

      // Twice the regular poll interval, under the idle one's jitter.
      clock.advance(2 * 60_000)
      await settle()
      expect(claims.length).toBe(before)

      clock.advance(IDLE_MS)
      await settle()
      expect(claims.length).toBe(before + 1)
      await dispatcher.stop(0)
    })

    it("sleeps until the next event is due, without polling before", async () => {
      let dueAt: number | null = 2_000
      const { dispatcher, clock, claims, pending } = setup({
        idlePollIntervalMs: IDLE_MS,
        nextDueAt: () => dueAt,
      })
      dispatcher.start()
      await settle()
      const before = claims.length

      clock.advance(1_999)
      await settle()
      expect(claims.length).toBe(before)

      pending.push(row())
      dueAt = null
      clock.advance(1)
      await settle()
      expect(claims.length).toBeGreaterThan(before)
      expect(pending).toHaveLength(0)
      await dispatcher.stop(0)
    })

    it("runs maintenance only while the database is in use", async () => {
      const { dispatcher, clock, written } = setup({
        // Longer than the test, so no poll counts as activity.
        idlePollIntervalMs: 24 * 60 * 60 * 1000,
      })
      dispatcher.start()
      clock.advance(0)
      await settle()
      expect(written(PURGE_DEAD)).toHaveLength(1)

      clock.advance(61 * 60 * 1000)
      await settle()
      expect(written(PURGE_DEAD)).toHaveLength(1)

      // In use for the next hour: the next turn runs.
      for (let elapsed = 0; elapsed < 61 * 60 * 1000; elapsed += 30_000) {
        dispatcher.activity()
        clock.advance(30_000)
        await settle()
      }
      expect(written(PURGE_DEAD)).toHaveLength(2)
      await dispatcher.stop(0)
    })
  })

  describe("backlog", () => {
    it("reports a pass that filled every slot, and not one that didn't", async () => {
      const onBacklog = jest.fn()
      const finishers: (() => void)[] = []
      const finish = () => finishers.shift()?.()
      const { dispatcher, pending } = setup({
        rows: [row({ id: "a" }), row({ id: "b" })],
        subscribers: {
          slow: () => new Promise<void>((resolve) => finishers.push(resolve)),
        },
        concurrency: 2,
        onBacklog,
      })
      dispatcher.start()
      await settle()
      expect(onBacklog).toHaveBeenCalledTimes(1)

      pending.push(row({ id: "c" }))
      finish()
      await settle()
      // One freed slot refilled is not a backlog.
      expect(onBacklog).toHaveBeenCalledTimes(1)
      finishers.splice(0).forEach((resolve) => resolve())
      await dispatcher.stop(0)
    })

    it("reports a pass that filled most of the slots while others were busy", async () => {
      const onBacklog = jest.fn()
      const finishers: (() => void)[] = []
      const { dispatcher, pending } = setup({
        rows: [row({ id: "a" })],
        subscribers: {
          slow: () => new Promise<void>((resolve) => finishers.push(resolve)),
        },
        concurrency: 4,
        onBacklog,
      })
      dispatcher.start()
      await settle()
      expect(onBacklog).not.toHaveBeenCalled()

      pending.push(row({ id: "b" }), row({ id: "c" }), row({ id: "d" }))
      dispatcher.wake()
      await settle()
      expect(onBacklog).toHaveBeenCalledTimes(1)
      finishers.splice(0).forEach((resolve) => resolve())
      await dispatcher.stop(0)
    })

    it("reports a backlog after a wake, however few slots were free", async () => {
      const onBacklog = jest.fn()
      const hangs = () => new Promise<void>(() => {})
      const { dispatcher, pending } = setup({
        rows: [row({ id: "1" }), row({ id: "2" }), row({ id: "3" })],
        subscribers: { hangs },
        concurrency: 4,
        onBacklog,
      })
      dispatcher.start()
      await settle()
      expect(onBacklog).not.toHaveBeenCalled()

      pending.push(row({ id: "4" }), row({ id: "5" }))
      dispatcher.wake()
      await settle()

      expect(onBacklog).toHaveBeenCalledTimes(1)
      expect(pending).toHaveLength(1)
      await dispatcher.stop(0)
    })
  })

  describe("activity log", () => {
    const lines = (write: jest.Mock) =>
      write.mock.calls.map(([line]) => JSON.parse(line))
    const fails = async () => {
      throw new Error("boom")
    }

    it("logs one line per event and subscriber a minute, with runs, dead letters and durations", async () => {
      const { dispatcher, clock, writeActivity, written } = setup({
        rows: [
          row({ id: "a" }),
          row({ id: "b" }),
          row({ id: "retried", max_attempts: 2 }),
        ],
        subscribers: { ok: async () => undefined, fails },
        logActivity: true,
      })

      dispatcher.start()
      await until(() => written(RECORD_FAILURE).length === 3)
      expect(writeActivity).not.toHaveBeenCalled()
      clock.advance(60_000)

      const deliveries = {
        type: "event_bus.deliveries",
        event_name: "order.placed",
        duration_sum_ms: 0,
        duration_max_ms: 0,
      }
      expect(lines(writeActivity)).toEqual([
        {
          ...deliveries,
          subscriber_id: "ok",
          succeeded: 3,
          failed: 0,
          dead: 0,
        },
        {
          ...deliveries,
          subscriber_id: "fails",
          succeeded: 0,
          failed: 3,
          dead: 2,
        },
      ])
      await dispatcher.stop(0)
    })

    it("sums the time a subscriber ran, and keeps its slowest run", async () => {
      const finish: (() => void)[] = []
      const { dispatcher, clock, writeActivity } = setup({
        rows: [row({ id: "a" }), row({ id: "b" })],
        subscribers: {
          slow: () => new Promise<void>((resolve) => finish.push(resolve)),
        },
        logActivity: true,
      })

      dispatcher.start()
      await until(() => finish.length === 2)
      clock.advance(100)
      finish[0]()
      await settle()
      clock.advance(200)
      finish[1]()
      await settle()
      await dispatcher.stop(0)

      expect(lines(writeActivity)).toContainEqual(
        expect.objectContaining({
          subscriber_id: "slow",
          succeeded: 2,
          duration_sum_ms: 400,
          duration_max_ms: 300,
        })
      )
    })

    it("names no subscriber for an event whose workers died", async () => {
      const { dispatcher, writeActivity, written } = setup({
        rows: [row({ deliveries: 4 })],
        subscribers: { a: async () => undefined },
        logActivity: true,
      })

      dispatcher.start()
      await until(() => written(MARK_DEAD).length === 1)
      await dispatcher.stop(0)

      expect(lines(writeActivity)).toContainEqual(
        expect.objectContaining({ subscriber_id: "unknown", dead: 1 })
      )
    })

    it("logs the queue's highest depth and lag of the minute, then that it drained, then nothing", async () => {
      let dueAt: number | null = 5_000
      const { dispatcher, clock, writeActivity, written } = setup({
        rows: [row()],
        idlePollIntervalMs: 10 * 60_000,
        nextDueAt: () => dueAt,
        pendingStats: () => [
          { event_name: "order.placed", count: "4", lag_ms: "900" },
          { event_name: "cart.updated", count: "2", lag_ms: null },
        ],
        subscribers: { ok: async () => undefined },
        logActivity: true,
      })
      const queue = () =>
        lines(writeActivity).filter(({ type }) => type === "event_bus.queue")

      dispatcher.start()
      await until(() => written(DELETE_DELIVERED).length === 1)
      await settle()
      dueAt = null
      clock.advance(5_000)
      await settle()
      clock.advance(55_000)
      expect(queue()).toEqual([
        { type: "event_bus.queue", pending: 6, dead: 0, lag_ms: 900 },
      ])

      // Idle, so no later sample reports that the queue drained.
      clock.advance(60_000)
      expect(queue().slice(1)).toEqual([
        { type: "event_bus.queue", pending: 0, dead: 0, lag_ms: 0 },
      ])

      const logged = writeActivity.mock.calls.length
      dispatcher.wake()
      await settle()
      clock.advance(60_000)
      expect(writeActivity).toHaveBeenCalledTimes(logged)
      await dispatcher.stop(0)
      expect(writeActivity).toHaveBeenCalledTimes(logged)
    })

    it("logs what is left when it stops", async () => {
      const { dispatcher, writeActivity, written } = setup({
        rows: [row()],
        subscribers: { ok: async () => undefined },
        logActivity: true,
      })

      dispatcher.start()
      await until(() => written(DELETE_DELIVERED).length === 1)
      await dispatcher.stop(0)

      expect(lines(writeActivity)).toContainEqual(
        expect.objectContaining({ subscriber_id: "ok", succeeded: 1 })
      )
    })

    it("logs where the queue ended up when it stops after a burst", async () => {
      let dueAt: number | null = 5_000
      const { dispatcher, clock, writeActivity, written } = setup({
        rows: [row()],
        idlePollIntervalMs: 10 * 60_000,
        nextDueAt: () => dueAt,
        pendingStats: () => [
          { event_name: "order.placed", count: "4", lag_ms: "900" },
        ],
        subscribers: { ok: async () => undefined },
        logActivity: true,
      })

      dispatcher.start()
      await until(() => written(DELETE_DELIVERED).length === 1)
      await settle()
      dueAt = null
      clock.advance(5_000)
      await settle()
      await dispatcher.stop(0)
      clock.advance(60_000)

      expect(
        lines(writeActivity).filter(({ type }) => type === "event_bus.queue")
      ).toEqual([
        { type: "event_bus.queue", pending: 4, dead: 0, lag_ms: 900 },
        { type: "event_bus.queue", pending: 0, dead: 0, lag_ms: 0 },
      ])
    })

    it("logs nothing unless it is on", async () => {
      const { dispatcher, clock, writeActivity, written } = setup({
        rows: [row()],
        subscribers: { fails },
      })

      dispatcher.start()
      await until(() => written(RECORD_FAILURE).length === 1)
      clock.advance(60_000)
      await dispatcher.stop(0)

      expect(writeActivity).not.toHaveBeenCalled()
    })
  })

  describe("metrics", () => {
    it("samples once more after a burst in idle mode, so the gauges don't keep it", async () => {
      let count = 5
      const { dispatcher, clock, queries } = setup({
        idlePollIntervalMs: 600_000,
        // A delayed event keeps the queue from draining.
        nextDueAt: () => 3_600_000,
        pendingStats: () => [{ event_name: "a", count, lag_ms: 0 }],
      })
      const sampled = jest.spyOn(dispatcher.metrics, "sampled")
      const samples = () =>
        queries.filter(({ sql }) => sql === PENDING_STATS).length
      dispatcher.start()
      await settle()
      expect(samples()).toBe(1)

      count = 1
      dispatcher.wake()
      await settle()
      expect(samples()).toBe(1)

      clock.advance(15_000)
      await settle()
      expect(samples()).toBe(2)
      expect(sampled).toHaveBeenLastCalledWith("pending", [
        expect.objectContaining({ count: 1 }),
      ])

      clock.advance(60_000)
      await settle()
      expect(samples()).toBe(2)
      await dispatcher.stop(0)
    })

    it("samples once more after a pass that ran during a sample", async () => {
      let finish!: (rows: unknown[]) => void
      const { dispatcher, clock, queries } = setup({
        idlePollIntervalMs: 600_000,
        nextDueAt: () => 3_600_000,
        pendingStats: () => new Promise((resolve) => (finish = resolve)),
      })
      dispatcher.start()
      await until(() => !!finish)
      dispatcher.wake()
      await settle()
      finish([])
      await settle()

      clock.advance(15_000)
      await settle()

      expect(queries.filter(({ sql }) => sql === PENDING_STATS)).toHaveLength(2)
      finish([])
      await dispatcher.stop(0)
    })

    it("takes no further sample once the queue drained", async () => {
      const { dispatcher, clock, queries } = setup({
        idlePollIntervalMs: 600_000,
      })
      dispatcher.start()
      await settle()
      dispatcher.wake()
      await settle()

      clock.advance(60_000)
      await settle()

      expect(queries.filter(({ sql }) => sql === PENDING_STATS)).toHaveLength(1)
      await dispatcher.stop(0)
    })

    it("samples under the sample lock, with a statement timeout", async () => {
      const { dispatcher, queries } = setup({ rows: [row()] })
      dispatcher.start()
      await settle()

      const sample = queries.filter(({ sql }) =>
        [SAMPLE_LOCK, SAMPLE_TIMEOUT, PENDING_STATS, DEAD_STATS].includes(sql)
      )
      expect(sample.map(({ sql }) => sql)).toEqual([
        SAMPLE_LOCK,
        SAMPLE_TIMEOUT,
        PENDING_STATS,
        SAMPLE_LOCK,
        SAMPLE_TIMEOUT,
        DEAD_STATS,
      ])
      expect(sample[1].params).toEqual(["1000"])
      await dispatcher.stop(0)
    })

    it("skips its sample while another instance holds the sample lock", async () => {
      const { dispatcher, queries } = setup({
        rows: [row()],
        sampleLocked: false,
      })
      const sampled = jest.spyOn(dispatcher.metrics, "sampled")
      dispatcher.start()
      await settle()

      expect(queries.some(({ sql }) => sql === SAMPLE_LOCK)).toBe(true)
      expect(queries.some(({ sql }) => sql === PENDING_STATS)).toBe(false)
      // Only the look-ahead's drain.
      expect(sampled.mock.calls).toEqual([["pending", []]])
      await dispatcher.stop(0)
    })

    it("drops a pending sample that finished after the queue drained", async () => {
      let finishStats!: (rows: unknown[]) => void
      const { dispatcher } = setup({
        rows: [row()],
        subscribers: { a: async () => undefined },
        pendingStats: () => new Promise((resolve) => (finishStats = resolve)),
      })
      const sampled = jest.spyOn(dispatcher.metrics, "sampled")
      dispatcher.start()
      await until(() => sampled.mock.calls.length > 0)

      finishStats([{ event_name: "order.placed", count: 1, lag_ms: 0 }])
      await settle()

      expect(
        sampled.mock.calls.filter(
          ([status, samples]) => status === "pending" && samples.length
        )
      ).toEqual([])
      await dispatcher.stop(0)
    })

    it("labels the runs of a subscriber without a subscriberId as anonymous", async () => {
      const { dispatcher, written } = setup({
        rows: [row()],
        subscribers: {
          "order.placed-01JABC": async () => undefined,
          named: async () => undefined,
        },
        generatedIds: ["order.placed-01JABC"],
      })
      const delivered = jest.spyOn(dispatcher.metrics, "delivered")
      dispatcher.start()
      await until(() => written(DELETE_DELIVERED).length === 1)

      expect(delivered.mock.calls.map(([, id]) => id).sort()).toEqual([
        "anonymous",
        "named",
      ])
      await dispatcher.stop(0)
    })

    it("claims again without waiting for a queue sample", async () => {
      const delivered = jest.fn(async () => undefined)
      const { dispatcher, pending, written } = setup({
        rows: [row({ id: "first" })],
        subscribers: { a: delivered },
        concurrency: 1,
        statsHang: true,
      })
      dispatcher.start()
      await settle()

      pending.push(row({ id: "second" }))
      dispatcher.wake()
      await settle()

      expect(written(DELETE_DELIVERED).map(([id]) => id)).toEqual([
        "first",
        "second",
      ])
      await dispatcher.stop(0)
    })
  })
})
