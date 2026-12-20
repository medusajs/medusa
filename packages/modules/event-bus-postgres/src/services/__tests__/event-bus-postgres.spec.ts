import { acquireRedisNotifier } from "@medusajs/framework/utils/distributed-dispatcher"
import { MAX_DELAY_MS } from "../../utils/delivery-options"
import PostgresEventBusService from "../event-bus-postgres"
import { RELEASE_GROUP } from "../sql"

jest.mock("@medusajs/framework/utils/distributed-dispatcher", () => ({
  ...jest.requireActual("@medusajs/framework/utils/distributed-dispatcher"),
  acquireRedisNotifier: jest.fn(),
}))

const createBus = (options: Record<string, unknown> = {}) => {
  const knex = { raw: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }) }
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
    })
    knex.raw.mockResolvedValueOnce({
      rows: [row("1", "a", true), row("2", "a", false), row("3", "b", false)],
    })

    await bus.releaseGroupedEvents("group")

    expect(knex.raw).toHaveBeenCalledTimes(1)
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
    knex.raw
      .mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }))
      .mockResolvedValueOnce({ rows: [{ id: "evbus_2" }], rowCount: 1 })

    await expect(bus.retryDeadLetters(["evbus_1", "evbus_2"])).resolves.toEqual(
      ["evbus_2"]
    )
    expect(knex.raw).toHaveBeenCalledTimes(2)
  })

  it("rethrows any other error from a retry", async () => {
    const { bus, knex } = createBus()
    knex.raw.mockRejectedValueOnce(new Error("boom"))

    await expect(bus.retryDeadLetters(["evbus_1"])).rejects.toThrow("boom")
    expect(knex.raw).toHaveBeenCalledTimes(1)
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

    it("warns at start that idle mode without a notifier delays its events", async () => {
      const { bus, logger } = createBus({ idlePollIntervalMs: 600_000 })

      await hooks(bus).onApplicationStart()

      expect(acquireRedisNotifier).not.toHaveBeenCalled()
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("Set the notifier option")
      )
    })
  })
})
