import PostgresEventBusService from "../event-bus-postgres"

const createBus = () => {
  const knex = { raw: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }) }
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

  it("doesn't touch the database when no event has a queued subscriber", async () => {
    const { bus, knex } = createBus()

    await bus.emit({ name: "no-subscriber", data: {} })

    expect(knex.raw).not.toHaveBeenCalled()
  })

  it("warns once per emit option it ignores", async () => {
    const { bus, logger } = createBus()
    bus.subscribe("a", jest.fn())

    await bus.emit({ name: "a", data: {} }, { delay: 100, attempts: 2 })
    await bus.emit(
      { name: "a", data: {}, options: { delay: 5, priority: 1 } },
      { delay: 100 }
    )

    expect(logger.warn.mock.calls.map(([message]) => message)).toEqual([
      'The Postgres event bus ignores the emit option "delay".',
      'The Postgres event bus ignores the emit option "priority".',
    ])
  })

  it("rejects grouped events before running interceptors or subscribers", async () => {
    const { bus, knex } = createBus()
    const interceptor = jest.fn()
    const inProcess = jest.fn()
    bus.addInterceptor(interceptor)
    bus.subscribe("a", inProcess, { inProcess: true })

    await expect(
      bus.emit({ name: "a", data: {}, metadata: { eventGroupId: "group" } })
    ).rejects.toThrow("doesn't support grouped events")

    expect(interceptor).not.toHaveBeenCalled()
    expect(inProcess).not.toHaveBeenCalled()
    expect(knex.raw).not.toHaveBeenCalled()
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
})
