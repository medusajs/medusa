import type { Clock } from "@medusajs/framework/utils/distributed-dispatcher"
import { Dispatcher } from "../dispatcher"
import {
  CLAIM_MESSAGES,
  DEAD_STATS,
  DELETE_AND_CLAIM_NEXT,
  DELETE_DELIVERED,
  EXTEND_LEASE,
  KEEP_AND_CLAIM_NEXT,
  KEEP_DELIVERED,
  LOCK_ORDERING_KEYS,
  MARK_DEAD,
  MessageRow,
  NEXT_DUE_AT,
  PENDING_STATS,
  PROMOTE_HEADS,
  PURGE_BATCH_SIZE,
  PURGE_DEAD,
  PURGE_DELIVERED,
  RECORD_FAILURE,
  RELEASE_HELD,
  SAMPLE_LOCK,
  SAMPLE_TIMEOUT,
  STRANDED_KEYS,
  TRY_LOCK_ORDERING_KEYS,
  QUEUED_STATS,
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
  ordering_key: null,
  completed_subscriber_ids: [],
  delete_on_delivery: false,
  ...overrides,
})

type Subscriber = (event: unknown) => Promise<void>

function setup({
  rows = [] as MessageRow[],
  subscribers = {} as Record<string, Subscriber>,
  concurrency = 10,
  writeRowCount = 1,
  purgeRowCounts = [] as number[],
  deliveredRetentionMinutes = 0,
  claimError = undefined as Error | undefined,
  idlePollIntervalMs = undefined as number | undefined,
  onBacklog = undefined as (() => void) | undefined,
  // When the next pending row is due, in clock time, or null for none.
  nextDueAt = (): number | null => null,
  statsHang = false,
  sampleLocked = true,
  pendingStats = (): unknown[] | Promise<unknown[]> => [],
  generatedIds = [] as string[],
  orderingHoldTimeoutMs = undefined as number | undefined,
  // Whether another transaction holds the ordering keys' locks.
  lockTaken = (): boolean => false,
  promoted = 0,
  strandedKeys = [] as string[],
  extendFails = (): boolean => false,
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
      if (sql === DELETE_AND_CLAIM_NEXT || sql === KEEP_AND_CLAIM_NEXT) {
        const [next] = pending.splice(0, 1)
        return {
          rows: [{ finished: writeRowCount, next: next ?? null }],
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
      if (sql === TRY_LOCK_ORDERING_KEYS) {
        const keys = lockTaken() ? [] : (params[0] as string[])
        return { rows: keys.map((key) => ({ key })), rowCount: keys.length }
      }
      if (sql === LOCK_ORDERING_KEYS && lockTaken()) {
        throw Object.assign(new Error("canceling statement"), { code: "57014" })
      }
      if (sql === PROMOTE_HEADS) {
        return { rows: [], rowCount: promoted }
      }
      if (sql === STRANDED_KEYS) {
        const keys = strandedKeys.map((key) => ({ key }))
        return { rows: keys, rowCount: keys.length }
      }
      if (sql === EXTEND_LEASE && extendFails()) {
        throw new Error("connection reset")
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
  const clock = fakeClock()
  // The statements of each transaction.
  const transactions: string[][] = []
  const transaction = jest.fn((run: (client: never) => Promise<unknown>) => {
    const statements: string[] = []
    transactions.push(statements)
    return run({
      query: (sql: string, params?: unknown[]) => {
        statements.push(sql)
        return client.query(sql, params)
      },
    } as never)
  }) as any
  const dispatcher = new Dispatcher({
    client: client as never,
    transaction,
    clock,
    owner: "evbus_owner",
    logger: logger as never,
    concurrency,
    pollIntervalMs: 60_000,
    idlePollIntervalMs,
    onBacklog,
    sampleIn: (run) => run(client as never),
    subscriberTimeoutMs: 500,
    orderingHoldTimeoutMs,
    deadLetterRetentionDays: 30,
    deliveredRetentionMinutes,
    subscribersOf: () =>
      Object.entries(subscribers).map(([id, subscriber]) => ({
        id,
        subscriber,
        generatedId: generatedIds.includes(id),
      })),
    toEvent: (message) => ({ name: message.event_name, data: message.data }),
  })
  // A delivered unkeyed row is deleted by the statement that claims the next.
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
    claims,
    written,
    pending,
    queries,
    transaction,
    transactions,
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
    const { dispatcher, queries, transactions } = setup({
      rows: [
        row({ id: "a", data: "a" }),
        row({ id: "b", data: "b" }),
        row({ id: "k", data: "k", ordering_key: "key" }),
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

    expect(delivered).toEqual(["a", "b", "k"])
    // The pass claimed only the first; each delivery claimed the next. The
    // keyed one is deleted under its key's lock, so it claims nothing.
    const statements = queries
      .filter(({ sql }) =>
        [CLAIM_MESSAGES, DELETE_AND_CLAIM_NEXT, DELETE_DELIVERED].includes(sql)
      )
      .map(({ sql, params }) => [sql, params[0]])
    expect(statements.slice(0, 4)).toEqual([
      [CLAIM_MESSAGES, "evbus_owner"],
      [DELETE_AND_CLAIM_NEXT, "a"],
      [DELETE_AND_CLAIM_NEXT, "b"],
      [DELETE_DELIVERED, "k"],
    ])
    expect(
      queries.find(({ sql }) => sql === DELETE_AND_CLAIM_NEXT)?.params
    ).toEqual(["a", "evbus_owner", 10_500])
    expect(
      transactions.filter((t) => t.includes(TRY_LOCK_ORDERING_KEYS))
    ).toEqual([[TRY_LOCK_ORDERING_KEYS, DELETE_DELIVERED, PROMOTE_HEADS]])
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

  it("ends a keyed head and promotes its key's next row in one transaction, and keeps a retrying one as its key's head", async () => {
    const { dispatcher, queries, transactions } = setup({
      rows: [
        row({ id: "delivered", ordering_key: "k" }),
        row({ id: "retrying", ordering_key: "k2", max_attempts: 2, data: 1 }),
      ],
      subscribers: {
        a: async (event: any) => {
          if (event.data === 1) {
            throw new Error("boom")
          }
        },
      },
    })

    dispatcher.start()
    await settle()
    await dispatcher.stop(0)

    // Queue samples run in transactions of their own.
    expect(
      transactions.filter((statements) =>
        statements.includes(TRY_LOCK_ORDERING_KEYS)
      )
    ).toEqual([[TRY_LOCK_ORDERING_KEYS, DELETE_DELIVERED, PROMOTE_HEADS]])
    // The other delivery's statements can come in between.
    const ordering = queries.filter(({ sql }) =>
      [TRY_LOCK_ORDERING_KEYS, DELETE_DELIVERED, PROMOTE_HEADS].includes(sql)
    )
    expect(ordering).toEqual([
      { sql: TRY_LOCK_ORDERING_KEYS, params: [["k"]] },
      { sql: DELETE_DELIVERED, params: ["delivered", "evbus_owner"] },
      { sql: PROMOTE_HEADS, params: [["k"]] },
    ])
    expect(
      queries.find(({ sql }) => sql === RECORD_FAILURE)?.params[0]
    ).toEqual("retrying")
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

  describe("a keyed head whose subscriber timed out", () => {
    const leaseMs = 500 + 10_000
    const lockedWrites = (transactions: string[][]) =>
      transactions.filter((t) => t.includes(TRY_LOCK_ORDERING_KEYS))

    /**
     * Runs a keyed head until its subscriber times out and it is held.
     */
    const holdHead = async (options: Parameters<typeof setup>[0] = {}) => {
      let finish!: () => void
      let fail!: (error: Error) => void
      const hangs = jest.fn(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = resolve
            fail = reject
          })
      )
      const context = setup({
        rows: [row({ ordering_key: "k" })],
        subscribers: { hangs },
        ...options,
      })
      context.dispatcher.start()
      await until(() => hangs.mock.calls.length === 1)
      context.clock.advance(500)
      await until(() => context.written(EXTEND_LEASE).length === 1)
      return { ...context, finish: () => finish(), fail: (e: Error) => fail(e) }
    }

    it("is held, renewing its lease, until the subscriber returns, and is delivered if that succeeded", async () => {
      const { dispatcher, clock, written, transactions, finish } =
        await holdHead()
      expect(written(EXTEND_LEASE)[0]).toEqual([
        "evbus_1",
        "evbus_owner",
        leaseMs,
      ])

      clock.advance(leaseMs / 2)
      await until(() => written(EXTEND_LEASE).length === 2)
      await settle()
      expect(lockedWrites(transactions)).toEqual([])
      expect(dispatcher.hasCapacity()).toBe(true)

      finish()
      await until(() => lockedWrites(transactions).length === 1)
      await settle()
      expect(lockedWrites(transactions)).toEqual([
        [TRY_LOCK_ORDERING_KEYS, DELETE_DELIVERED, PROMOTE_HEADS],
      ])
      expect(written(RECORD_FAILURE)).toEqual([])
      await dispatcher.stop(0)
    })

    it("fails its attempt if the subscriber fails late", async () => {
      const { dispatcher, written, fail } = await holdHead()

      fail(new Error("boom"))
      await until(() => written(RECORD_FAILURE).length === 1)

      expect(written(RECORD_FAILURE)[0][5]).toBe(
        "hangs: Subscriber timed out after 500ms"
      )
      await dispatcher.stop(0)
    })

    it("records its failed attempt at shutdown, so it can't be redelivered forever", async () => {
      const { dispatcher, written } = await holdHead()

      await dispatcher.stop(0)

      const failures = written(RECORD_FAILURE)
      expect(failures).toHaveLength(1)
      const [params] = failures
      expect(params.slice(0, 6)).toEqual([
        "evbus_1",
        "evbus_owner",
        "[]",
        true,
        0,
        "hangs: Subscriber timed out after 500ms",
      ])
      expect(JSON.parse(params[6] as string)).toEqual([
        {
          subscriber_id: "hangs",
          message: "Subscriber timed out after 500ms",
          stack: expect.any(String),
        },
      ])
    })

    it("lets its key continue after orderingHoldTimeoutMs, and keeps the slot taken", async () => {
      const { dispatcher, clock, written, logger, finish } = await holdHead({
        orderingHoldTimeoutMs: 2_000,
        concurrency: 1,
      })

      clock.advance(1_999)
      await settle()
      expect(written(RECORD_FAILURE)).toEqual([])

      clock.advance(1)
      await until(() => written(RECORD_FAILURE).length === 1)
      await settle()
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining("orderingHoldTimeoutMs")
      )
      expect(dispatcher.hasCapacity()).toBe(false)

      finish()
      await settle()
      expect(dispatcher.hasCapacity()).toBe(true)
      await dispatcher.stop(0)
    })

    it("renews its lease again within a second of a failed renewal", async () => {
      let failing = true
      const { dispatcher, clock, written, finish } = await holdHead({
        extendFails: () => failing,
      })
      failing = false

      clock.advance(1_000)
      await until(() => written(EXTEND_LEASE).length === 2)

      // Renewed: the next one is due after half a lease.
      await settle()
      clock.advance(1_000)
      await settle()
      expect(written(EXTEND_LEASE)).toHaveLength(2)
      finish()
      await settle()
      await dispatcher.stop(0)
    })
  })

  it("keeps trying to end a keyed head while its key's lock is taken, without holding a connection", async () => {
    let taken = true
    const { dispatcher, clock, written, transactions, logger } = setup({
      rows: [row({ ordering_key: "k" })],
      subscribers: { a: async () => undefined },
      lockTaken: () => taken,
    })
    const tries = () =>
      transactions.filter((t) => t.includes(TRY_LOCK_ORDERING_KEYS)).length

    dispatcher.start()
    await until(() => tries() === 1)
    await settle()
    expect(tries()).toBe(1)
    expect(written(EXTEND_LEASE)).toHaveLength(1)

    clock.advance(250)
    await until(() => tries() === 2)
    await settle()
    expect(written(DELETE_DELIVERED)).toEqual([])
    expect(logger.warn).toHaveBeenCalledTimes(1)

    taken = false
    clock.advance(500)
    await until(() => written(DELETE_DELIVERED).length === 1)
    await dispatcher.stop(0)
  })

  it("hands back a delivered keyed head whose lock is still taken at shutdown", async () => {
    const { dispatcher, written } = setup({
      rows: [row({ ordering_key: "k" })],
      subscribers: { a: async () => undefined },
      lockTaken: () => true,
    })
    dispatcher.start()
    await until(() => written(EXTEND_LEASE).length === 1)

    await dispatcher.stop(0)

    expect(written(RELEASE_HELD)).toEqual([["evbus_owner"]])
    expect(written(DELETE_DELIVERED)).toEqual([])
  })

  it("asks for no other instance when it promotes a key's next row", async () => {
    const onBacklog = jest.fn()
    let finish!: () => void
    const { dispatcher, pending, claims } = setup({
      rows: [row({ id: "a", ordering_key: "k" }), row({ id: "slow" })],
      concurrency: 2,
      promoted: 1,
      onBacklog,
      subscribers: {
        s: async () => {
          await new Promise<void>((resolve) => (finish ??= resolve))
        },
      },
    })
    dispatcher.start()
    await until(() => claims.length > 0 && !!finish)
    onBacklog.mockClear()

    // The promoted row fills the one slot its predecessor freed.
    pending.push(row({ id: "b", ordering_key: "k" }))
    finish()
    await until(() => pending.length === 0)
    await settle()

    expect(onBacklog).not.toHaveBeenCalled()
    await dispatcher.stop(0)
  })

  it("repairs keys without a head every minute, but doesn't keep an idle database awake with it", async () => {
    const { dispatcher, clock, queries } = setup({
      idlePollIntervalMs: 60 * 60_000,
      strandedKeys: ["k"],
      promoted: 0,
    })
    const repairs = () =>
      queries.filter(({ sql }) => sql === STRANDED_KEYS).length

    dispatcher.start()
    clock.advance(0)
    await until(() => repairs() === 1)
    for (let i = 0; i < 5; i++) {
      await settle()
      dispatcher.activity()
      clock.advance(60_000)
    }
    await settle()
    expect(repairs()).toBe(6)

    // Without other activity, its own statements don't count.
    for (let i = 0; i < 10; i++) {
      clock.advance(60_000)
      await settle()
    }
    expect(repairs()).toBeLessThanOrEqual(7)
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

  it("keeps a delivered event with the subscribers that ran, unless it opted out", async () => {
    const { dispatcher, queries, written } = setup({
      rows: [
        row({ id: "kept", completed_subscriber_ids: ["earlier"] }),
        row({ id: "opted-out", delete_on_delivery: true }),
        row({ id: "keyed", ordering_key: "key" }),
      ],
      concurrency: 1,
      deliveredRetentionMinutes: 1,
      subscribers: { a: async () => undefined },
    })

    dispatcher.start()
    await until(() => written(KEEP_DELIVERED).length === 1)

    const params = (sql: string) =>
      queries.filter((query) => query.sql === sql).map((query) => query.params)
    expect(params(KEEP_AND_CLAIM_NEXT)).toEqual([
      ["kept", "evbus_owner", expect.any(Number), '["earlier","a"]'],
    ])
    expect(params(DELETE_AND_CLAIM_NEXT)).toEqual([
      ["opted-out", "evbus_owner", expect.any(Number)],
    ])
    expect(params(KEEP_DELIVERED)).toEqual([["keyed", "evbus_owner", '["a"]']])
    await dispatcher.stop(0)
  })

  it("purges delivered events every few minutes", async () => {
    const { dispatcher, clock, written } = setup({
      deliveredRetentionMinutes: 1,
    })
    dispatcher.start()
    clock.advance(0)
    await settle()
    expect(written(PURGE_DELIVERED)).toEqual([[1]])

    clock.advance(5 * 60 * 1000)
    await settle()
    expect(written(PURGE_DELIVERED)).toHaveLength(2)
    await dispatcher.stop(0)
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

  it("doesn't keep an idle database awake by purging delivered events", async () => {
    const { dispatcher, clock, written } = setup({
      idlePollIntervalMs: 24 * 60 * 60 * 1000,
      deliveredRetentionMinutes: 1,
    })
    dispatcher.start()
    clock.advance(0)
    await settle()

    for (let elapsed = 0; elapsed < 60; elapsed += 5) {
      clock.advance(5 * 60 * 1000)
      await settle()
    }
    expect(written(PURGE_DELIVERED)).toHaveLength(1)
    await dispatcher.stop(0)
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
        [
          SAMPLE_LOCK,
          SAMPLE_TIMEOUT,
          PENDING_STATS,
          QUEUED_STATS,
          DEAD_STATS,
        ].includes(sql)
      )
      expect(sample.map(({ sql }) => sql)).toEqual([
        SAMPLE_LOCK,
        SAMPLE_TIMEOUT,
        PENDING_STATS,
        SAMPLE_LOCK,
        SAMPLE_TIMEOUT,
        QUEUED_STATS,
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
      // Only the look-ahead's drain, which leaves queued rows to their sample.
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
