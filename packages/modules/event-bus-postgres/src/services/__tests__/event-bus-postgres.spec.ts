import PostgresEventBusService from "../event-bus-postgres"

const createBus = () => {
  const knex = {
    raw: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    transaction: jest.fn(async (run: (trx: unknown) => Promise<unknown>) =>
      run(knex)
    ),
  }
  const logger = { warn: jest.fn(), error: jest.fn(), info: jest.fn() }
  const bus = new PostgresEventBusService(
    { logger: logger as any, eventBusPostgresConnection: knex },
    {},
    { worker_mode: "server" } as any
  )
  return { bus, knex, logger }
}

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

  it("imports events with their progress, under ids that stay the same across imports", async () => {
    const { bus, knex } = createBus()
    const availableAt = new Date("2026-12-18T10:00:00.000Z")
    const message = {
      sourceId: "events-queue:7",
      name: "a",
      data: { id: 1 },
      metadata: { source: "redis" },
      options: {
        attempts: 3,
        backoff: { type: "fixed" as const, delay: 1000 },
        priority: 5,
        jobId: "order|1",
        delay: 60_000,
        orderingKey: "key",
        removeOnComplete: true,
      },
      attemptsMade: 1,
      completedSubscriberIds: ["sub-a"],
      availableAt,
    }

    await bus.importMessages([message])
    await bus.importMessages([
      { ...message, options: { attempts: 1 }, attemptsMade: 2 },
    ])

    const [first, second] = knex.raw.mock.calls.map(([, [json]]) =>
      JSON.parse(json)
    )
    expect(first).toEqual([
      {
        id: expect.stringMatching(/^evbus_imp_[0-9a-f]{32}$/),
        event_name: "a",
        data: { id: 1 },
        metadata: { source: "redis" },
        max_attempts: 3,
        backoff: { type: "fixed", delay: 1000 },
        priority: 5,
        dedup_id: "job:order|1",
        attempts: 1,
        completed_subscriber_ids: ["sub-a"],
        available_at: availableAt.toISOString(),
      },
    ])
    expect(second[0].id).toBe(first[0].id)
    // An imported event keeps at least one attempt.
    expect(second[0].max_attempts).toBe(3)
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

  it("stores grouped events without running interceptors or in-process subscribers, keeps them at least a day, and keeps their delay for the release", async () => {
    const { bus, knex, logger } = createBus()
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
        wait_ms: 24 * 60 * 60 * 1000,
        delay_ms: 100,
      }),
    ])
    expect(JSON.parse(knex.raw.mock.calls[1][1][0])).toEqual([
      expect.objectContaining({
        wait_ms: 2 * 24 * 60 * 60 * 1000,
        delay_ms: null,
      }),
    ])
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("runs interceptors and in-process subscribers when a group is released, and releases only events with a queued subscriber", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    const inProcess = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", jest.fn())
    bus.subscribe("b", inProcess, { inProcess: true })
    const row = (id: string, event_name: string, dedup_id: string | null) => ({
      id,
      event_name,
      data: { id },
      metadata: { eventGroupId: "group" },
      dedup_id,
    })
    knex.raw
      .mockResolvedValueOnce({
        rows: [row("1", "a", "d"), row("2", "a", "d"), row("3", "b", null)],
      })
      .mockResolvedValueOnce({ rows: [{ released: 1 }] })

    await bus.releaseGroupedEvents("group")

    expect(interceptor).toHaveBeenCalledTimes(3)
    expect(interceptor).toHaveBeenCalledWith(expect.anything(), {
      isGrouped: true,
      eventGroupId: "group",
    })
    expect(inProcess).toHaveBeenCalledTimes(1)
    const [released, read] = knex.raw.mock.calls[1][1]
    expect(JSON.parse(released)).toEqual([
      {
        id: "1",
        metadata: expect.objectContaining({
          eventGroupId: "group",
          published_at: expect.any(String),
        }),
        ord: 0,
      },
    ])
    expect(read).toEqual(["1", "2", "3"])
    expect(knex.transaction).not.toHaveBeenCalled()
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
    const [[lock, [lockKeys]], [insert, [json]], [promote, [promoteKeys]]] =
      knex.raw.mock.calls
    expect(lock).toContain("pg_advisory_xact_lock")
    expect(lockKeys).toEqual(["prod_1", "prod_2"])
    expect(insert).toContain("INSERT INTO event_bus_message")
    expect(JSON.parse(json).map((row) => [row.ordering_key, row.ord])).toEqual([
      ["prod_1", 0],
      ["prod_2", 1],
      ["prod_1", 2],
      [null, 3],
    ])
    expect(promote).toContain("SET status = 'pending'")
    expect(promoteKeys).toEqual(["prod_1", "prod_2"])
  })

  it("stores the ordering key of grouped events without locking it until the group is released", async () => {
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

    knex.raw.mockReset().mockResolvedValue({ rows: [], rowCount: 0 })
    knex.raw.mockResolvedValueOnce({
      rows: [
        {
          id: "1",
          event_name: "a",
          data: {},
          metadata: { eventGroupId: "group" },
          dedup_id: null,
          ordering_key: "prod_1",
        },
      ],
    })

    await bus.releaseGroupedEvents("group")

    expect(knex.transaction).toHaveBeenCalledTimes(1)
    expect(knex.raw.mock.calls[1][1]).toEqual([["prod_1"]])
    expect(knex.raw.mock.calls[2][0]).toContain("WITH released AS")
    expect(knex.raw.mock.calls[3][1]).toEqual([["prod_1"]])
  })

  it("ignores an ordering key that isn't a non-empty string, with a warning", async () => {
    const { bus, knex, logger } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit({ name: "a", data: {}, options: { orderingKey: 42 as any } })

    expect(knex.transaction).not.toHaveBeenCalled()
    expect(JSON.parse(knex.raw.mock.calls[0][1][0])).toEqual([
      expect.objectContaining({ ordering_key: null }),
    ])
    expect(logger.warn).toHaveBeenCalledWith(
      'The Postgres event bus ignores the invalid "orderingKey" of a, and uses the default instead.'
    )
  })
})
