import type { Clock } from "@medusajs/framework/utils/distributed-dispatcher"
import { Dispatcher } from "../dispatcher"
import {
  CLAIM_MESSAGES,
  DELETE_DELIVERED,
  MARK_DEAD,
  MessageRow,
  RECORD_FAILURE,
  RELEASE_HELD,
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

async function settle() {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve))
  }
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
} = {}) {
  const pending = [...rows]
  const queries: { sql: string; params: unknown[] }[] = []
  const claims: number[] = []
  const client = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params })
      if (sql === CLAIM_MESSAGES) {
        claims.push(params[2] as number)
        const claimed = pending.splice(0, params[2] as number)
        return { rows: claimed, rowCount: claimed.length }
      }
      if (sql.includes("min(available_at)")) {
        return { rows: [{ at: null }], rowCount: 1 }
      }
      if (sql.startsWith("DELETE") && sql.includes("LIMIT")) {
        return { rows: [], rowCount: 0 }
      }
      return { rows: [], rowCount: writeRowCount }
    },
  }
  const logger = { warn: jest.fn(), error: jest.fn(), info: jest.fn() }
  const clock = fakeClock()
  const dispatcher = new Dispatcher({
    client: client as never,
    clock,
    owner: "evbus_owner",
    logger: logger as never,
    concurrency,
    pollIntervalMs: 60_000,
    subscriberTimeoutMs: 500,
    subscribersOf: () =>
      Object.entries(subscribers).map(([id, subscriber]) => ({
        id,
        subscriber,
      })),
    toEvent: (message) => ({ name: message.event_name, data: message.data }),
  })
  const written = (sql: string) =>
    queries.filter((query) => query.sql === sql).map((query) => query.params)
  return { dispatcher, clock, logger, claims, written, pending }
}

describe("Dispatcher", () => {
  it("deletes a delivered event", async () => {
    const delivered = jest.fn(async () => undefined)
    const { dispatcher, written } = setup({
      rows: [row()],
      subscribers: { a: delivered },
    })

    dispatcher.start()
    await settle()

    expect(delivered).toHaveBeenCalledTimes(1)
    expect(written(DELETE_DELIVERED)).toEqual([["evbus_1", "evbus_owner"]])
    await dispatcher.stop(0)
  })

  it("runs only the subscribers that have not succeeded", async () => {
    const done = jest.fn(async () => undefined)
    const pending = jest.fn(async () => undefined)
    const { dispatcher } = setup({
      rows: [row({ completed_subscriber_ids: ["done"] })],
      subscribers: { done, pending },
    })

    dispatcher.start()
    await settle()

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
    await settle()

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
    await settle()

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
    await settle()
    clock.advance(500)
    await settle()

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
    await settle()
    expect(claims.length).toBeGreaterThan(before)
    expect(hangs).toHaveBeenCalledTimes(2)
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
    await settle()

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
    await settle()

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("was no longer held by this instance")
    )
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

  it("hands back nothing when no delivery is in progress", async () => {
    const { dispatcher, written } = setup({
      rows: [row()],
      subscribers: { a: async () => undefined },
    })
    dispatcher.start()
    await settle()

    await dispatcher.stop(100)

    expect(written(RELEASE_HELD)).toEqual([])
  })
})
