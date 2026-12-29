import { acquireRedisNotifier } from "@medusajs/framework/utils/distributed-dispatcher"
import { MAX_DELAY_MS } from "../../utils/delivery-options"
import PostgresEventBusService from "../event-bus-postgres"
import { CLAIM_MESSAGES, RELEASE_GROUP, RELEASE_HELD, RETRY_DEAD } from "../sql"

jest.mock("@medusajs/framework/utils/distributed-dispatcher", () => ({
  ...jest.requireActual("@medusajs/framework/utils/distributed-dispatcher"),
  acquireRedisNotifier: jest.fn(),
}))

const createBus = (options: Record<string, unknown> = {}) => {
  const knex = {
    raw: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    transaction: jest.fn(async (run: (trx: unknown) => Promise<unknown>) =>
      run(knex)
    ),
  }
  const logger = { warn: jest.fn(), error: jest.fn(), info: jest.fn() }
  const bus = new PostgresEventBusService(
    { logger: logger as any, eventBusPostgresConnection: knex },
    options,
    { worker_mode: "server" } as any
  )
  return { bus, knex, logger }
}

// fromKnex binds `$n` placeholders in the order they appear in the statement.
const paramsOf = (statement: string, [, bindings]: unknown[][]) => {
  const params: unknown[] = []
  ;[...statement.matchAll(/\$(\d+)/g)].forEach(([, n], i) => {
    params[Number(n) - 1] = bindings[i]
  })
  return params
}
async function waitUntil(condition: () => boolean) {
  for (let i = 0; i < 1000; i++) {
    if (condition()) {
      return
    }
    await new Promise((resolve) => setImmediate(resolve))
  }
  throw new Error("Timed out waiting for the condition")
}

/**
 * Makes the locks of `keys` time out. Other statements return `rowsOf`.
 */
const lockTimesOut = (
  knex: ReturnType<typeof createBus>["knex"],
  keys: string[],
  rowsOf: (sql: string) => unknown[] = () => []
) =>
  knex.raw.mockImplementation(async (sql: string, bindings: unknown[]) => {
    if (
      sql.includes("(pg_advisory_xact_lock(") &&
      (bindings.find(Array.isArray) as string[]).some((k) => keys.includes(k))
    ) {
      throw Object.assign(new Error("canceling statement"), { code: "57014" })
    }
    const rows = rowsOf(sql)
    return { rows, rowCount: rows.length }
  })

/**
 * Counts the wakes a `server` instance publishes.
 */
const watchWakes = async (bus: PostgresEventBusService) => {
  const wake = jest.fn()
  const notifier = {
    publish: jest.fn(async () => wake()),
    releaseWake: jest.fn(async () => undefined),
  }
  ;(acquireRedisNotifier as jest.Mock).mockReturnValueOnce({
    value: notifier,
    release: jest.fn(),
  })
  await hooks(bus).onApplicationStart()
  return wake
}

const hooks = (bus: PostgresEventBusService) =>
  (bus as any).__hooks as Record<string, () => Promise<void>>

describe("PostgresEventBusService", () => {
  it("writes the events of one emit in one statement", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())
    bus.subscribe("b", jest.fn())

    await bus.emit([
      { name: "a", data: { id: 1 } },
      { name: "b", data: { id: 2 } },
      { name: "no-subscriber", data: {} },
    ])

    expect(knex.raw).toHaveBeenCalledTimes(1)
    const [, [json]] = knex.raw.mock.calls[0]
    expect(JSON.parse(json)).toEqual([
      expect.objectContaining({ event_name: "a", data: { id: 1 } }),
      expect.objectContaining({ event_name: "b", data: { id: 2 } }),
    ])
  })

  it("doesn't touch the database when no event has a queued subscriber", async () => {
    const { bus, knex } = createBus()

    await bus.emit({ name: "no-subscriber", data: {} })

    expect(knex.raw).not.toHaveBeenCalled()
  })

  it("warns once per emit option it ignores", async () => {
    const { bus, logger } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit(
      { name: "a", data: {} },
      { removeOnComplete: true, delay: 100, attempts: 2 }
    )
    await bus.emit(
      {
        name: "a",
        data: {},
        options: { lifo: true, deduplication: { id: "x", ttl: 10 } },
      },
      { removeOnComplete: true }
    )

    expect(logger.warn.mock.calls.map(([message]) => message)).toEqual([
      'The Postgres event bus ignores the emit option "removeOnComplete".',
      'The Postgres event bus ignores the emit option "lifo".',
      'The Postgres event bus ignores the emit option "deduplication.ttl".',
    ])
  })

  it("stores priority, delay and dedup id per row", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit(
      [
        { name: "a", data: {}, options: { priority: 10, jobId: "j" } },
        { name: "a", data: {} },
      ],
      { delay: 500, internal: true }
    )

    const [, [json]] = knex.raw.mock.calls[0]
    expect(JSON.parse(json)).toEqual([
      expect.objectContaining({
        status: "pending",
        priority: 10,
        wait_ms: 500,
        dedup_id: "job:j",
      }),
      expect.objectContaining({
        status: "pending",
        priority: 2_097_151,
        wait_ms: 500,
        dedup_id: null,
      }),
    ])
  })

  it("stores grouped events without running interceptors or in-process subscribers, with their delay, and keeps them at least a day", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    const inProcess = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", inProcess, { inProcess: true })

    await bus.emit(
      { name: "a", data: {}, metadata: { eventGroupId: "group" } },
      { delay: 100, groupedEventsTTL: 600 }
    )
    await bus.emit(
      { name: "b", data: {}, metadata: { eventGroupId: "group" } },
      { groupedEventsTTL: 2 * 24 * 60 * 60 }
    )

    expect(interceptor).not.toHaveBeenCalled()
    expect(inProcess).not.toHaveBeenCalled()
    expect(JSON.parse(knex.raw.mock.calls[0][1][0])).toEqual([
      expect.objectContaining({
        event_name: "a",
        status: "grouped",
        event_group_id: "group",
        delay_ms: 100,
        wait_ms: 24 * 60 * 60 * 1000,
      }),
    ])
    expect(JSON.parse(knex.raw.mock.calls[1][1][0])).toEqual([
      expect.objectContaining({
        delay_ms: null,
        wait_ms: 2 * 24 * 60 * 60 * 1000,
      }),
    ])
  })

  it("doesn't store a grouped event that no subscriber or interceptor would see", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("queued", jest.fn())
    bus.subscribe("in-process", jest.fn(), { inProcess: true })

    await bus.emit(
      ["queued", "in-process", "unseen"].map((name) => ({
        name,
        data: {},
        metadata: { eventGroupId: "group" },
      }))
    )

    expect(
      JSON.parse(knex.raw.mock.calls[0][1][0]).map(
        (row: { event_name: string }) => row.event_name
      )
    ).toEqual(["queued", "in-process"])
  })

  it("takes the group first, then runs interceptors and in-process subscribers on every event of it", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    const inProcess = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", jest.fn())
    bus.subscribe("b", inProcess, { inProcess: true })
    const row = (id: string, event_name: string, released: boolean) => ({
      id,
      event_name,
      data: { id },
      metadata: { eventGroupId: "group" },
      released,
      keys_left: null,
    })
    knex.raw.mockResolvedValueOnce({
      rows: [row("1", "a", true), row("2", "a", false), row("3", "b", false)],
    })

    await bus.releaseGroupedEvents("group")

    // Without keyed rows, one statement and no transaction.
    expect(knex.raw).toHaveBeenCalledTimes(1)
    expect(knex.transaction).not.toHaveBeenCalled()
    const [groupId, eventNames, publishedAt] = paramsOf(
      RELEASE_GROUP,
      knex.raw.mock.calls[0]
    )
    expect(groupId).toBe("group")
    expect(eventNames).toEqual(["a"])
    expect(interceptor).toHaveBeenCalledTimes(3)
    expect(interceptor).toHaveBeenCalledWith(expect.anything(), {
      isGrouped: true,
      eventGroupId: "group",
    })
    expect(inProcess).toHaveBeenCalledTimes(1)
    expect(inProcess.mock.calls[0][0].metadata.published_at).toEqual(
      new Date(publishedAt as string)
    )
  })

  it("runs nothing for a group another release already took", async () => {
    const { bus } = createBus()
    const interceptor = jest.fn()
    bus.addInterceptor(interceptor)

    await bus.releaseGroupedEvents("group")

    expect(interceptor).not.toHaveBeenCalled()
  })

  it("keeps every event when a wildcard subscriber is queued", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("*", jest.fn())

    await bus.releaseGroupedEvents("group")

    const [groupId, eventNames] = paramsOf(
      RELEASE_GROUP,
      knex.raw.mock.calls[0]
    )
    expect(groupId).toBe("group")
    expect(eventNames).toBeNull()
  })

  it("passes only the event names with a queued subscriber to a release", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())
    bus.subscribe("b", jest.fn(), { inProcess: true } as any)

    await bus.releaseGroupedEvents("group")

    expect(paramsOf(RELEASE_GROUP, knex.raw.mock.calls[0])[1]).toEqual(["a"])
  })

  it("lowers a delay or a group TTL above the maximum, and warns", async () => {
    const { bus, knex, logger } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit({ name: "a", data: {} }, { delay: 1e20 })
    await bus.emit(
      { name: "a", data: {}, metadata: { eventGroupId: "group" } },
      { groupedEventsTTL: Infinity }
    )

    const [first] = JSON.parse(knex.raw.mock.calls[0][1][0])
    const [second] = JSON.parse(knex.raw.mock.calls[1][1][0])
    expect(first.wait_ms).toBe(MAX_DELAY_MS)
    expect(second.wait_ms).toBe(MAX_DELAY_MS)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(`"delay" of a to its maximum`)
    )
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(`"groupedEventsTTL" to its maximum`)
    )
  })

  it("warns once when it caps a grouped event's delay", async () => {
    const { bus, knex, logger } = createBus()
    bus.subscribe("a", jest.fn())
    const groupedEvent = {
      name: "a",
      data: {},
      metadata: { eventGroupId: "group" },
    }

    await bus.emit(groupedEvent, { delay: 30 * 24 * 60 * 60 * 1000 })
    await bus.emit(groupedEvent, { delay: 30 * 24 * 60 * 60 * 1000 })

    const [row] = JSON.parse(knex.raw.mock.calls[0][1][0])
    expect(row.delay_ms).toBe(2_147_483_647)
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("caps the delay of grouped events")
    )
  })

  it("runs the retry again when a dedup id became pending during it", async () => {
    const { bus, knex } = createBus()
    const noKeys = { rows: [], rowCount: 0 }
    knex.raw
      .mockResolvedValueOnce(noKeys)
      .mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }))
      .mockResolvedValueOnce({ rows: [{ id: "evbus_2" }], rowCount: 1 })

    await expect(bus.retryDeadLetters(["evbus_1", "evbus_2"])).resolves.toEqual(
      ["evbus_2"]
    )
    expect(knex.raw).toHaveBeenCalledTimes(3)
  })

  it("rethrows any other error from a retry", async () => {
    const { bus, knex } = createBus()
    knex.raw
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockRejectedValueOnce(new Error("boom"))

    await expect(bus.retryDeadLetters(["evbus_1"])).rejects.toThrow("boom")
    expect(knex.raw).toHaveBeenCalledTimes(2)
  })

  it("doesn't deliver on a server instance", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())

    await (bus as any).__hooks.onApplicationStart()
    await bus.emit({ name: "a", data: {} })
    await new Promise((resolve) => setTimeout(resolve, 10))

    // Only the insert: no claim, no purge.
    expect(knex.raw).toHaveBeenCalledTimes(1)
    expect(knex.raw.mock.calls[0][0]).toContain("INSERT INTO")
    await (bus as any).__hooks.onApplicationShutdown()
  })

  it("lists dead letters with their metadata dates restored", async () => {
    const { bus, knex } = createBus()
    knex.raw.mockResolvedValueOnce({
      rows: [
        {
          id: "evbus_1",
          event_name: "a",
          data: {},
          metadata: { created_at: "2026-12-01T00:00:00.000Z" },
          attempts: 1,
          completed_subscriber_ids: [],
          last_error: "a: boom",
          available_at: "2026-12-02T00:00:00.000Z",
        },
      ],
      rowCount: 1,
    })

    const [deadLetter] = await bus.listDeadLetters()

    expect(deadLetter.metadata?.created_at).toEqual(
      new Date("2026-12-01T00:00:00.000Z")
    )
    expect(deadLetter.failed_at).toEqual(new Date("2026-12-02T00:00:00.000Z"))
  })

  it("bounds the dead-letter page", async () => {
    const { bus, knex } = createBus()

    await bus.listDeadLetters({ limit: 10_000, offset: -5 })
    await bus.listDeadLetters({ limit: -1, offset: 2.7 })

    // Limit and offset are the last two bindings.
    expect(
      knex.raw.mock.calls.map(([, bindings]) => bindings.slice(-2))
    ).toEqual([
      [500, 0],
      [1, 2],
    ])
  })

  it("inserts keyed events under their keys' lock, then promotes their heads, in one transaction", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit([
      { name: "a", data: {}, options: { orderingKey: "prod_1" } },
      { name: "a", data: {}, options: { orderingKey: "prod_2" } },
      { name: "a", data: {}, options: { orderingKey: "prod_1" } },
      { name: "a", data: {} },
    ])

    expect(knex.transaction).toHaveBeenCalledTimes(1)
    expect(knex.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "read committed",
    })
    const [
      [timeout, [timeoutMs]],
      [lock, [, lockKeys]],
      [insert, [json]],
      [promote, [promoteKeys]],
    ] = knex.raw.mock.calls
    expect(timeout).toContain("statement_timeout")
    expect(timeoutMs).toBe("5000")
    expect(lock).toContain("pg_advisory_xact_lock")
    expect(lockKeys).toEqual(["prod_1", "prod_2"])
    expect(insert).toContain("INSERT INTO event_bus_message")
    expect(
      JSON.parse(json).map((row: any) => [row.ordering_key, row.ord])
    ).toEqual([
      ["prod_1", 0],
      ["prod_2", 1],
      ["prod_1", 2],
      [null, 3],
    ])
    expect(promote).toContain("SET status = 'pending'")
    expect(promoteKeys).toEqual(["prod_1", "prod_2"])
  })

  it("stores the ordering key of grouped events, and locks it only when the group is released", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit({
      name: "a",
      data: {},
      metadata: { eventGroupId: "group" },
      options: { orderingKey: "prod_1" },
    })

    expect(knex.transaction).not.toHaveBeenCalled()
    expect(JSON.parse(knex.raw.mock.calls[0][1][0])).toEqual([
      expect.objectContaining({ status: "grouped", ordering_key: "prod_1" }),
    ])

    const interceptor = jest.fn()
    bus.addInterceptor(interceptor)
    const taken = (id: string | null, keysLeft: string[] | null) => ({
      id,
      event_name: "a",
      data: {},
      metadata: { eventGroupId: "group" },
      released: id !== null,
      keys_left: keysLeft,
    })
    knex.raw.mockReset().mockResolvedValue({ rows: [], rowCount: 0 })
    // The unkeyed pass takes "1" and leaves prod_1's rows; the keyed pass
    // takes "2" under prod_1's lock, which is free.
    knex.raw
      .mockResolvedValueOnce({ rows: [taken("1", ["prod_1"])] })
      .mockResolvedValueOnce({ rows: [{ key: "prod_1" }] })
      .mockResolvedValueOnce({ rows: [taken("2", null)] })

    await bus.releaseGroupedEvents("group")

    expect(knex.transaction).toHaveBeenCalledTimes(1)
    const [
      [first, firstBindings],
      [lock, lockBindings],
      [release, releaseBindings],
      [, promote],
    ] = knex.raw.mock.calls
    expect(first).toContain("WITH taken AS")
    expect(firstBindings).toContainEqual([])
    expect(lock).toContain("pg_try_advisory_xact_lock")
    expect(lockBindings).toEqual([["prod_1"]])
    expect(release).toContain("WITH taken AS")
    expect(releaseBindings).toContainEqual(["prod_1"])
    expect(promote).toEqual([["prod_1"]])
    expect(interceptor).toHaveBeenCalledTimes(2)
  })

  it("ignores an ordering key in jobOptions, with a warning", async () => {
    const { bus, knex, logger } = createBus({
      jobOptions: { attempts: 2, orderingKey: "everything" },
    })
    bus.subscribe("a", jest.fn())

    await bus.emit({ name: "a", data: {} })

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('ignores "orderingKey" in jobOptions')
    )
    expect(knex.transaction).not.toHaveBeenCalled()
    expect(JSON.parse(knex.raw.mock.calls[0][1][0])).toEqual([
      expect.objectContaining({ ordering_key: null, max_attempts: 2 }),
    ])
  })

  it("retries a keyed dead letter under its key's lock", async () => {
    const { bus, knex } = createBus()
    knex.raw.mockResolvedValueOnce({ rows: [{ key: "prod_1" }] })

    await bus.retryDeadLetters(["evbus_1"])

    expect(knex.transaction).toHaveBeenCalledTimes(1)
    expect(knex.raw.mock.calls.map(([sql]) => sql)).toEqual([
      expect.stringContaining("SELECT DISTINCT ordering_key"),
      expect.stringContaining("ordering_seq = CASE"),
      // Taken, so the lock is waited for, for a limited time.
      expect.stringContaining("pg_try_advisory_xact_lock"),
      expect.stringContaining("set_config('statement_timeout'"),
      expect.stringContaining("pg_advisory_xact_lock"),
      expect.stringContaining("ordering_seq = CASE"),
      expect.stringContaining("SET status = 'pending'"),
    ])
    // Unkeyed dead letters outside the transaction, then only those of the
    // locked key.
    const retries = knex.raw.mock.calls.filter(([sql]) =>
      sql.includes("ordering_seq = CASE")
    )
    expect(
      retries.map((call) => paramsOf(RETRY_DEAD, call).slice(0, 2))
    ).toEqual([
      [["evbus_1"], null],
      [["evbus_1"], ["prod_1"]],
    ])
  })

  it("splits the keys of an emit into transactions of at most 500 keys, keeping each key's rows together", async () => {
    const { bus, knex } = createBus()
    bus.subscribe("a", jest.fn())

    const keys = Array.from({ length: 1001 }, (_, k) => `key_${k}`)
    await bus.emit([
      { name: "a", data: {} },
      ...keys.map((key) => ({
        name: "a",
        data: {},
        options: { orderingKey: key },
      })),
      { name: "a", data: {}, options: { orderingKey: "key_0" } },
    ])

    expect(knex.transaction).toHaveBeenCalledTimes(3)
    const locks = knex.raw.mock.calls.filter(([sql]) =>
      sql.includes("(pg_advisory_xact_lock(")
    )
    // Bindings follow the statement's order: the timeout, then the keys.
    expect(
      locks.map(([, bindings]) => bindings.find(Array.isArray).length)
    ).toEqual([500, 500, 1])
    const inserts = knex.raw.mock.calls
      .filter(([sql]) => sql.includes("INSERT INTO"))
      .map(([, [json]]) => JSON.parse(json))
    expect(inserts.map((rows) => rows.length)).toEqual([502, 500, 1])
    expect(inserts[0][0]).toEqual(
      expect.objectContaining({ ordering_key: null, ord: 0 })
    )
    expect(
      inserts[0]
        .filter((row) => row.ordering_key === "key_0")
        .map((row) => row.ord)
    ).toEqual([1, 1002])
  })

  it("fails an emit that waited too long for its keys' lock, with a clear error", async () => {
    const { bus, knex } = createBus({ orderingLockTimeoutMs: 250 })
    bus.subscribe("a", jest.fn())
    lockTimesOut(knex, ["hot"])

    await expect(
      bus.emit({ name: "a", data: {}, options: { orderingKey: "hot" } })
    ).rejects.toThrow(
      /timed out waiting for the lock of 1 ordering key\(s\) \(hot\)/
    )
    expect(knex.raw.mock.calls[1][1]).toEqual(["250"])
    // Nothing is stored yet, so the caller can decide to emit again.
    expect(knex.transaction).toHaveBeenCalledTimes(1)
  })

  it("still handles the events a release took when the lock of the rest times out, then rejects", async () => {
    const { bus, knex } = createBus({
      notifier: { type: "redis", url: "redis://localhost" },
    })
    const interceptor = jest.fn()
    const inProcess = jest.fn()
    bus.subscribe("a", jest.fn())
    bus.subscribe("a", inProcess, { inProcess: true } as any)
    bus.addInterceptor(interceptor)
    const wake = await watchWakes(bus)
    lockTimesOut(knex, ["hot"], (sql) =>
      sql.includes("WITH taken AS")
        ? [
            {
              id: "1",
              event_name: "a",
              data: {},
              metadata: { eventGroupId: "group" },
              released: true,
              keys_left: ["hot"],
            },
          ]
        : []
    )

    await expect(bus.releaseGroupedEvents("group")).rejects.toThrow(
      "timed out waiting for the lock"
    )

    expect(interceptor).toHaveBeenCalledTimes(1)
    expect(inProcess).toHaveBeenCalledTimes(1)
    expect(wake).toHaveBeenCalledTimes(1)
    // Callers only log a failed release, so the lock is tried 3 times.
    expect(knex.transaction).toHaveBeenCalledTimes(3)
  })

  it("wakes for the events stored before a later batch of keys fails", async () => {
    const { bus, knex } = createBus({
      notifier: { type: "redis", url: "redis://localhost" },
    })
    bus.subscribe("a", jest.fn())
    const wake = await watchWakes(bus)
    lockTimesOut(knex, ["key_500"])

    await expect(
      bus.emit(
        Array.from({ length: 501 }, (_, k) => ({
          name: "a",
          data: {},
          options: { orderingKey: `key_${k}` },
        }))
      )
    ).rejects.toThrow("timed out waiting for the lock")

    expect(wake).toHaveBeenCalledTimes(1)
    expect(knex.transaction).toHaveBeenCalledTimes(4)
  })

  it("doesn't wake when nothing was stored", async () => {
    const { bus, knex } = createBus({
      notifier: { type: "redis", url: "redis://localhost" },
    })
    bus.subscribe("a", jest.fn())
    const wake = await watchWakes(bus)
    lockTimesOut(knex, ["hot"])

    await expect(
      bus.emit({ name: "a", data: {}, options: { orderingKey: "hot" } })
    ).rejects.toThrow("timed out waiting for the lock")
    expect(wake).not.toHaveBeenCalled()
  })

  it.each(["orderingLockTimeoutMs", "orderingHoldTimeoutMs"])(
    "rejects an invalid %s",
    (option) => {
      expect(() => createBus({ [option]: 0 })).toThrow(
        `${option} must be a positive number`
      )
    }
  )

  it("rejects an ordering key longer than 512 characters before anything runs", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", jest.fn())

    await expect(
      bus.emit({ name: "a", data: {} }, { orderingKey: "k".repeat(513) })
    ).rejects.toThrow("at most 512")
    expect(interceptor).not.toHaveBeenCalled()
    expect(knex.raw).not.toHaveBeenCalled()

    await bus.emit({
      name: "a",
      data: {},
      options: { orderingKey: "k".repeat(512) },
    })
    expect(knex.transaction).toHaveBeenCalledTimes(1)
  })

  it("treats a null ordering key as none, without a warning, also over the emit's key", async () => {
    const { bus, knex, logger } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit(
      { name: "a", data: {}, options: { orderingKey: null } },
      {
        orderingKey: "prod_1",
      }
    )

    expect(knex.transaction).not.toHaveBeenCalled()
    expect(JSON.parse(knex.raw.mock.calls[0][1][0])).toEqual([
      expect.objectContaining({ ordering_key: null }),
    ])
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("releases a group's keys a batch at a time, and warns about keys left once its passes run out", async () => {
    const { bus, knex, logger } = createBus()
    bus.subscribe("a", jest.fn())
    const keys = Array.from({ length: 700 }, (_, k) => `key_${k}`)
    const releasedWith: string[][] = []
    knex.raw.mockImplementation(async (sql: string, bindings: unknown[]) => {
      if (!sql.includes("WITH taken AS")) {
        return { rows: [], rowCount: 0 }
      }
      const locked = bindings.find(Array.isArray) as string[]
      releasedWith.push(locked)
      // Each pass leaves the keys not locked yet, and a new one keeps coming.
      const done = new Set(releasedWith.flat())
      const left = [...keys, `new_${releasedWith.length}`].filter(
        (key) => !done.has(key)
      )
      return { rows: [{ id: null, keys_left: left }] }
    })

    await bus.releaseGroupedEvents("group")

    // The unkeyed pass, two batches of keys, then one pass for new keys.
    expect(releasedWith.map((locked) => locked.length)).toEqual([
      0, 500, 201, 1,
    ])
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("1 ordering key(s) of group group got rows")
    )
  })

  it("rejects an ordering key that isn't a non-empty string before anything runs", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", jest.fn())

    for (const orderingKey of [42, "", {}]) {
      await expect(
        bus.emit({
          name: "a",
          data: {},
          options: { orderingKey: orderingKey as any },
        })
      ).rejects.toThrow("must be a non-empty string, or null")
    }
    expect(interceptor).not.toHaveBeenCalled()
    expect(knex.raw).not.toHaveBeenCalled()
  })

  describe("on a server instance", () => {
    const notifier = { publish: jest.fn().mockResolvedValue(undefined) }
    const release = jest.fn().mockResolvedValue(undefined)

    beforeEach(() => {
      jest.mocked(acquireRedisNotifier).mockReset()
      jest
        .mocked(acquireRedisNotifier)
        .mockReturnValue({ value: notifier as never, release })
      notifier.publish.mockClear()
      release.mockClear()
    })

    it("wakes the workers through the notifier, and releases it on shutdown", async () => {
      const { bus } = createBus({
        notifier: { type: "redis", url: "redis://localhost:6379" },
      })
      bus.subscribe("a", jest.fn())
      await hooks(bus).onApplicationStart()

      await bus.emit({ name: "a", data: {} })
      expect(notifier.publish).toHaveBeenCalledWith(
        expect.objectContaining({ type: "wake", target: "event_bus" })
      )

      await hooks(bus).onApplicationShutdown()
      expect(release).toHaveBeenCalledTimes(1)
    })

    it("still wakes the workers for events emitted while other modules drain", async () => {
      const { bus } = createBus({
        notifier: { type: "redis", url: "redis://localhost:6379" },
      })
      bus.subscribe("a", jest.fn())
      await hooks(bus).onApplicationStart()
      await hooks(bus).onApplicationPrepareShutdown()

      await bus.emit({ name: "a", data: {} })

      expect(notifier.publish).toHaveBeenCalledTimes(1)
      expect(release).not.toHaveBeenCalled()
      await hooks(bus).onApplicationShutdown()
      expect(release).toHaveBeenCalledTimes(1)
    })

    it("warns at start that idle mode without a notifier delays its events", async () => {
      const { bus, logger } = createBus({ idlePollIntervalMs: 600_000 })

      await hooks(bus).onApplicationStart()

      expect(acquireRedisNotifier).not.toHaveBeenCalled()
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("Set the notifier option")
      )
    })
  })

  it.each([-1, NaN, Infinity, "60"])(
    "rejects a deliveredRetentionMinutes of %s",
    (value) => {
      expect(() =>
        createBus({ deliveredRetentionMinutes: value as number })
      ).toThrow("deliveredRetentionMinutes must be a number of minutes")
    }
  )

  it.each([0, -1, NaN, Infinity])("rejects a poll interval of %p", (value) => {
    expect(() => createBus({ pollIntervalMs: value })).toThrow(
      "pollIntervalMs must be a positive number"
    )
    expect(() => createBus({ idlePollIntervalMs: value })).toThrow(
      "idlePollIntervalMs must be a positive number"
    )
  })

  describe("on a worker instance", () => {
    // As fromKnex sends it.
    const asSent = (statement: string) => statement.replace(/\$\d+/g, "?")
    let listener: (message: unknown) => void
    let connectionChanged: (connected: boolean) => void
    const unsubscribe = jest.fn()
    const stopConnectionWatch = jest.fn()
    const release = jest.fn().mockResolvedValue(undefined)
    const notifier = {
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn(async (handler: (message: unknown) => void) => {
        listener = handler
        return unsubscribe
      }),
      claimWake: jest.fn().mockResolvedValue(true),
      releaseWake: jest.fn().mockResolvedValue(undefined),
      onConnectionChange: jest.fn((handler: (connected: boolean) => void) => {
        connectionChanged = handler
        return stopConnectionWatch
      }),
    }
    const wake = { type: "wake", origin: "evbus_other", target: "event_bus" }

    const createWorker = (claimable = 0, releasedRowCount = 0) => {
      let left = claimable
      const knex = {
        raw: jest.fn(async (sql: string) => {
          if (sql === asSent(CLAIM_MESSAGES) && left > 0) {
            left--
            const row = {
              id: `evbus_${left}`,
              event_name: "a",
              data: {},
              metadata: null,
              max_attempts: 1,
              backoff: null,
              attempts: 0,
              deliveries: 1,
              completed_subscriber_ids: [],
            }
            return { rows: [row], rowCount: 1 }
          }
          if (sql === asSent(RELEASE_HELD)) {
            return { rows: [], rowCount: releasedRowCount }
          }
          return { rows: [], rowCount: 0 }
        }),
        transaction: jest.fn(async (run: (trx: unknown) => Promise<unknown>) =>
          run(knex)
        ),
      }
      const logger = { warn: jest.fn(), error: jest.fn(), info: jest.fn() }
      const bus = new PostgresEventBusService(
        { logger: logger as any, eventBusPostgresConnection: knex },
        {
          concurrency: 1,
          notifier: { type: "redis", url: "redis://localhost:6379" },
        },
        { worker_mode: "worker" } as any
      )
      const claims = () =>
        knex.raw.mock.calls.filter(([sql]) => sql === asSent(CLAIM_MESSAGES))
          .length
      return { bus, knex, logger, claims }
    }

    const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0]

    beforeEach(() => {
      jest.mocked(acquireRedisNotifier).mockReset()
      jest
        .mocked(acquireRedisNotifier)
        .mockReturnValue({ value: notifier as never, release })
      for (const mock of [
        ...Object.values(notifier),
        unsubscribe,
        stopConnectionWatch,
        release,
      ]) {
        mock.mockClear()
      }
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it("releases its wake claim before waking another worker for a backlog", async () => {
      const { bus } = createWorker(2)
      const finishers: (() => void)[] = []
      bus.subscribe(
        "a",
        () => new Promise<void>((resolve) => finishers.push(resolve))
      )
      await hooks(bus).onApplicationStart()

      await waitUntil(() => notifier.publish.mock.calls.length === 1)
      finishers.forEach((finish) => finish())

      expect(notifier.releaseWake).toHaveBeenCalledWith(
        expect.stringMatching(/^evbus_/),
        "event_bus"
      )
      expect(order(notifier.releaseWake)).toBeLessThan(order(notifier.publish))
      expect(notifier.publish).toHaveBeenCalledWith(
        expect.objectContaining({ type: "wake", target: "event_bus" })
      )
      finishers.splice(0).forEach((finish) => finish())
      await hooks(bus).onApplicationShutdown()
    })

    it("leaves a wake to other workers while its slots are full", async () => {
      const { bus } = createWorker(1)
      let finish!: () => void
      bus.subscribe(
        "a",
        () => new Promise<void>((resolve) => (finish = resolve))
      )
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      await waitUntil(() => !!finish)

      listener(wake)
      expect(notifier.claimWake).not.toHaveBeenCalled()

      finish()
      await new Promise((resolve) => setTimeout(resolve, 10))
      listener(wake)
      expect(notifier.claimWake).toHaveBeenCalledTimes(1)
      await hooks(bus).onApplicationShutdown()
    })

    it("stops listening for wakes before it waits for deliveries at shutdown", async () => {
      const { bus } = createWorker(1)
      let finish!: () => void
      bus.subscribe(
        "a",
        () => new Promise<void>((resolve) => (finish = resolve))
      )
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      await waitUntil(() => !!finish)

      let stopped = false
      const stopping = hooks(bus)
        .onApplicationShutdown()
        .then(() => (stopped = true))
      await waitUntil(() => unsubscribe.mock.calls.length === 1)
      expect(stopConnectionWatch).toHaveBeenCalledTimes(1)
      expect(stopped).toBe(false)

      finish()
      await stopping
      expect(order(unsubscribe)).toBeLessThan(order(release))
    })

    it("wakes another worker for the rows it hands back at shutdown, before closing the notifier", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] })
      const { bus } = createWorker(1, 1)
      let started = false
      bus.subscribe("a", () => {
        started = true
        return new Promise(() => {})
      })
      await hooks(bus).onApplicationStart()
      await waitUntil(() => started)
      notifier.publish.mockClear()
      notifier.releaseWake.mockClear()

      const stopping = hooks(bus).onApplicationShutdown()
      await jest.advanceTimersByTimeAsync(10_000)
      await stopping

      expect(notifier.publish).toHaveBeenCalledTimes(1)
      expect(order(notifier.releaseWake)).toBeLessThan(order(notifier.publish))
      expect(order(notifier.publish)).toBeLessThan(order(release))
    })

    it("wakes another worker at shutdown for the retries and delayed events it knew of", async () => {
      const { bus } = createWorker()
      await hooks(bus).onApplicationStart()

      await hooks(bus).onApplicationPrepareShutdown()

      expect(notifier.publish).toHaveBeenCalledTimes(1)
      await hooks(bus).onApplicationShutdown()
    })

    it("shuts down without waiting for an unreachable Redis", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] })
      const { bus, claims } = createWorker()
      bus.subscribe("a", jest.fn())
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      const never = new Promise<never>(() => {})
      unsubscribe.mockReturnValueOnce(never)
      notifier.releaseWake.mockReturnValueOnce(never)

      const stopping = hooks(bus).onApplicationPrepareShutdown()
      await jest.advanceTimersByTimeAsync(2_000)
      await stopping

      const before = claims()
      await bus.emit({ name: "a", data: {} })
      await jest.advanceTimersByTimeAsync(5_000)
      expect(claims()).toBe(before)
      await hooks(bus).onApplicationShutdown()
    })

    it("shuts down when unsubscribing fails", async () => {
      const { bus } = createWorker()
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      unsubscribe.mockRejectedValueOnce(new Error("max retries"))

      await expect(
        hooks(bus).onApplicationPrepareShutdown()
      ).resolves.toBeUndefined()
      await hooks(bus).onApplicationShutdown()
    })

    it("subscribes to wakes again once Redis is back, if it failed to at boot", async () => {
      notifier.subscribe.mockRejectedValueOnce(new Error("max retries"))
      const { bus, claims } = createWorker()
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(notifier.subscribe).toHaveBeenCalledTimes(1)

      connectionChanged(true)
      await (bus as any).wakesSubscribed()
      connectionChanged(false)
      connectionChanged(true)

      expect(notifier.subscribe).toHaveBeenCalledTimes(2)
      expect(notifier.onConnectionChange).toHaveBeenCalledTimes(1)
      await new Promise((resolve) => setTimeout(resolve, 10))
      const before = claims()
      listener(wake)
      await waitUntil(() => claims() > before)
      await hooks(bus).onApplicationShutdown()
    })

    it("wakes another worker for an event it emits while its slots are full", async () => {
      const { bus } = createWorker(1)
      let finish!: () => void
      bus.subscribe(
        "a",
        () => new Promise<void>((resolve) => (finish = resolve))
      )
      await hooks(bus).onApplicationStart()
      await waitUntil(() => !!finish)
      await new Promise((resolve) => setTimeout(resolve, 10))
      notifier.publish.mockClear()
      notifier.releaseWake.mockClear()

      await bus.emit({ name: "a", data: {} })
      await waitUntil(() => notifier.publish.mock.calls.length === 1)

      expect(order(notifier.releaseWake)).toBeLessThan(order(notifier.publish))
      finish()
      await hooks(bus).onApplicationShutdown()
    })

    it("looks for due events when it can't claim a wake", async () => {
      const { bus, claims } = createWorker()
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      await new Promise((resolve) => setTimeout(resolve, 10))
      const before = claims()
      notifier.claimWake.mockRejectedValueOnce(new Error("NOPERM"))

      listener(wake)

      await waitUntil(() => claims() > before)
      await hooks(bus).onApplicationShutdown()
    })

    it("looks for due events when claiming a wake gets no answer", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] })
      const { bus, logger } = createWorker()
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      notifier.claimWake.mockReturnValueOnce(new Promise<never>(() => {}))

      listener(wake)
      await jest.advanceTimersByTimeAsync(1_000)

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("looking for events anyway")
      )
      await hooks(bus).onApplicationShutdown()
    })

    it("looks for due events when the notifier's connection changes", async () => {
      const { bus, claims } = createWorker()
      bus.subscribe("a", jest.fn())
      await hooks(bus).onApplicationStart()
      await (bus as any).wakesSubscribed()
      await new Promise((resolve) => setTimeout(resolve, 10))
      const before = claims()

      connectionChanged(true)

      await waitUntil(() => claims() > before)
      await hooks(bus).onApplicationShutdown()
    })

    it("says how long events from other instances wait while Redis is lost", async () => {
      const { bus, logger } = createWorker()
      await hooks(bus).onApplicationStart()

      jest.mocked(acquireRedisNotifier).mock.calls[0][0].onConnectionLost!(
        new Error("down")
      )

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("next poll, every 1000ms: down")
      )
      await hooks(bus).onApplicationShutdown()
    })
  })
})
