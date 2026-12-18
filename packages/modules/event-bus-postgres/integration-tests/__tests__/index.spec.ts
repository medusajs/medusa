import {
  Modules,
  ModulesSdkUtils,
  composeMessage,
} from "@medusajs/framework/utils"
import {
  moduleIntegrationTestRunner,
  TestDatabaseUtils,
} from "@medusajs/test-utils"
import { acquireDispatcherPool } from "@medusajs/framework/utils/distributed-dispatcher"
import { metrics } from "@medusajs/framework/opentelemetry/api"
import {
  AggregationTemporality,
  MeterProvider,
  MetricReader,
} from "@opentelemetry/sdk-metrics"
import { setTimeout as sleep } from "node:timers/promises"
import PostgresEventBusService from "../../src/services/event-bus-postgres"
import { EventBusPostgresModuleOptions } from "../../src/types"

jest.setTimeout(60_000)

const baseOptions: EventBusPostgresModuleOptions = {
  pollIntervalMs: 50,
  subscriberTimeoutMs: 500,
}

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379"

/**
 * Collects the provider's metrics. Set as the global meter provider before
 * any dispatcher starts, since the API hands out a no-op meter until then.
 */
class TestMetricReader extends MetricReader {
  constructor() {
    super({
      aggregationTemporalitySelector: () => AggregationTemporality.CUMULATIVE,
    })
  }
  protected async onForceFlush() {}
  protected async onShutdown() {}
}
const metricReader = new TestMetricReader()
metrics.setGlobalMeterProvider(new MeterProvider({ readers: [metricReader] }))

/**
 * The points of a metric, as attributes and value.
 */
async function metricPoints(name: string) {
  const { resourceMetrics } = await metricReader.collect()
  return resourceMetrics.scopeMetrics
    .filter(({ scope }) => scope.name === "@medusajs/event-bus-postgres")
    .flatMap(({ metrics }) => metrics)
    .filter(({ descriptor }) => descriptor.name === name)
    .flatMap(({ dataPoints }) =>
      (dataPoints as Array<{ attributes: object; value: unknown }>).map(
        ({ attributes, value }) => ({ attributes, value })
      )
    )
}

const poolDriver = {
  createPgConnection: ModulesSdkUtils.createPgConnection,
  stripSslMode: (url: string | undefined) => url,
}

const logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
} as any

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 10_000
) {
  const deadline = Date.now() + timeoutMs
  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for the condition")
    }
    await sleep(20)
  }
}

const message = (name: string, data: Record<string, unknown> = {}) =>
  composeMessage(name, {
    data,
    action: "created",
    source: "test",
    object: "test",
  })

const migrationsPath = __dirname + "/../../src/migrations"

/**
 * Creates the database if it does not exist and runs the module's
 * migrations on it, as `db:migrate` does for a module given its own
 * database.
 */
async function prepareEventDatabase(name: string) {
  const admin = ModulesSdkUtils.createPgConnection({
    clientUrl: TestDatabaseUtils.getDatabaseURL("postgres"),
    schema: "public",
  })
  try {
    await admin.raw(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
    await admin.raw(`CREATE DATABASE "${name}"`)
  } finally {
    await admin.destroy()
  }
  await ModulesSdkUtils.buildMigrationScript({
    moduleName: Modules.EVENT_BUS,
    pathToMigrations: migrationsPath,
  })({
    options: {
      database: { clientUrl: TestDatabaseUtils.getDatabaseURL(name) },
    },
    logger,
  } as any)
}

type Mode = "same database" | "separate database"

/**
 * The provider's suite, run with events in the application's database and in
 * a database of their own.
 */
function providerSuite(mode: Mode) {
  const separate = mode === "separate database"
  const eventDbName = `medusa-event-bus-postgres-events-${
    process.env.JEST_WORKER_ID ?? "1"
  }`
  const eventDbUrl = TestDatabaseUtils.getDatabaseURL(eventDbName)
  const moduleOptions: EventBusPostgresModuleOptions = separate
    ? { ...baseOptions, database: { clientUrl: eventDbUrl } }
    : baseOptions

  moduleIntegrationTestRunner<PostgresEventBusService>({
    moduleName: Modules.EVENT_BUS,
    resolve: __dirname + "/../../src",
    // The schema comes from the migration, so the suite covers it.
    pathToMigrations: migrationsPath,
    moduleOptions,
    testSuite: ({ service: appEventBus, medusaApp, dbConfig }) => {
      describe(`Postgres event bus (${mode})`, () => {
        let eventBus: PostgresEventBusService
        let knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>
        const instances: PostgresEventBusService[] = []

        const rows = async () =>
          (
            await knex.raw(
              `SELECT * FROM event_bus_message ORDER BY created_at, id`
            )
          ).rows

        // Another instance on the same database, as a second process would be.
        const createInstance = (
          workerMode: "worker" | "server" | "shared" = "worker",
          options: EventBusPostgresModuleOptions = moduleOptions
        ) => {
          const instance = new PostgresEventBusService(
            { logger, eventBusPostgresConnection: knex },
            options,
            { worker_mode: workerMode } as any
          )
          instances.push(instance)
          return instance
        }

        const start = (bus: PostgresEventBusService) =>
          (bus as any).__hooks.onApplicationStart()

        beforeAll(async () => {
          if (separate) {
            await prepareEventDatabase(eventDbName)
          }
          knex = ModulesSdkUtils.createPgConnection({
            clientUrl: separate ? eventDbUrl : dbConfig.clientUrl,
            schema: dbConfig.schema,
          })
        })

        afterAll(async () => {
          await knex.destroy()
        })

        // The runner starts the app, so its event bus already dispatches. The
        // tests drive dispatchers of their own instead.
        beforeEach(async () => {
          await medusaApp.onApplicationPrepareShutdown()
          if (separate) {
            // The runner clears only the app database.
            await knex.raw(`TRUNCATE event_bus_message`)
          }
          eventBus = createInstance()
        })

        afterEach(async () => {
          await medusaApp.onApplicationShutdown()
          for (const instance of instances.splice(0)) {
            await (instance as any).__hooks.onApplicationShutdown()
          }
        })

        it("loads as the event bus module and dispatches once the app starts", async () => {
          const subscriber = jest.fn().mockResolvedValue(undefined)
          appEventBus.subscribe("booted", subscriber)
          await medusaApp.onApplicationStart()

          await appEventBus.emit(message("booted"))

          await waitFor(() => subscriber.mock.calls.length === 1)
          await waitFor(async () => (await rows()).length === 0)
        })

        if (separate) {
          it("stores events only in its own database", async () => {
            const appKnex = ModulesSdkUtils.createPgConnection({
              clientUrl: dbConfig.clientUrl,
              schema: dbConfig.schema,
            })
            try {
              appEventBus.subscribe("separate", jest.fn())
              await appEventBus.emit(message("separate"))

              expect(await rows()).toEqual([
                expect.objectContaining({ event_name: "separate" }),
              ])
              // The runner migrates the app database too; nothing lands there.
              const { rows: appRows } = await appKnex.raw(
                `SELECT count(*)::int AS count FROM event_bus_message`
              )
              expect(appRows[0].count).toBe(0)
            } finally {
              await appKnex.destroy()
            }
          })
        }

        describe("idle mode", () => {
          const IDLE_MS = 60_000
          let pool: ReturnType<typeof acquireDispatcherPool>
          let queries = 0
          const count = () => {
            queries++
          }

          // The dispatcher pool is shared per database, so this is the pool the
          // instances under test claim with. Emits go through `knex`.
          beforeEach(() => {
            pool = acquireDispatcherPool(poolDriver, undefined, knex as never)
            ;(pool.value as any).on("query", count)
            knex.on("query", count)
            queries = 0
          })

          afterEach(async () => {
            knex.off("query", count)
            ;(pool.value as any).off("query", count)
            await pool.release()
          })

          // Until the passes the start and the last change caused have run.
          const settled = async () => {
            let last = -1
            while (last !== queries) {
              last = queries
              await sleep(200)
            }
          }

          it("runs no query while nothing is pending", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              idlePollIntervalMs: IDLE_MS,
            })
            bus.subscribe("idle", jest.fn())
            await start(bus)
            await settled()
            expect(queries).toBeGreaterThan(0)

            queries = 0
            // Forty times the active poll interval.
            await sleep(2_000)

            expect(queries).toBe(0)
          })

          it("polls as usual without idle mode", async () => {
            const bus = createInstance("worker")
            bus.subscribe("idle", jest.fn())
            await start(bus)
            await sleep(300)

            queries = 0
            await sleep(500)

            expect(queries).toBeGreaterThan(0)
          })

          it("wakes on an emit, delivers, and goes quiet again", async () => {
            const delivered = jest.fn().mockResolvedValue(undefined)
            const bus = createInstance("shared", {
              ...moduleOptions,
              idlePollIntervalMs: IDLE_MS,
            })
            bus.subscribe("wake", delivered)
            await start(bus)
            await settled()

            const startedAt = Date.now()
            await bus.emit(message("wake"))
            await waitFor(() => delivered.mock.calls.length === 1)
            expect(Date.now() - startedAt).toBeLessThan(IDLE_MS)
            await waitFor(async () => (await rows()).length === 0)

            await settled()
            queries = 0
            await sleep(1_000)
            expect(queries).toBe(0)
          })

          it("claims everything due on a wake, not only the event that woke it", async () => {
            const delivered: string[] = []
            const worker = createInstance("worker", {
              ...moduleOptions,
              idlePollIntervalMs: IDLE_MS,
            })
            worker.subscribe("*", async (event) => {
              delivered.push(event.name)
            })
            await start(worker)
            await settled()

            // Emitted where nothing wakes the worker.
            const server = createInstance("server")
            server.subscribe("*", jest.fn())
            await server.emit(message("from-server"))
            await sleep(500)
            expect(delivered).toEqual([])

            await worker.emit(message("from-worker"))

            await waitFor(() => delivered.length === 2)
            expect(delivered.sort()).toEqual(["from-server", "from-worker"])
          })

          it("sleeps until a delayed event is due, without polling", async () => {
            const delivered = jest.fn().mockResolvedValue(undefined)
            const bus = createInstance("shared", {
              ...moduleOptions,
              idlePollIntervalMs: IDLE_MS,
            })
            bus.subscribe("later", delivered)
            await start(bus)
            await settled()

            const emittedAt = Date.now()
            await bus.emit(message("later"), { delay: 2_000 })
            await settled()
            queries = 0
            await sleep(Math.max(0, emittedAt + 1_500 - Date.now()))

            expect(queries).toBe(0)
            expect(delivered).not.toHaveBeenCalled()

            await waitFor(() => delivered.mock.calls.length === 1)
            const tookMs = Date.now() - emittedAt
            expect(tookMs).toBeGreaterThanOrEqual(1_900)
            expect(tookMs).toBeLessThan(5_000)
          })
        })

        describe("Redis wakes", () => {
          it("wakes an idle worker for an event emitted on a server", async () => {
            const options = {
              ...moduleOptions,
              idlePollIntervalMs: 60_000,
              notifier: { type: "redis" as const, url: REDIS_URL },
            }
            const delivered = jest.fn().mockResolvedValue(undefined)
            const worker = createInstance("worker", options)
            worker.subscribe("cross", delivered)
            await start(worker)
            const server = createInstance("server", options)
            server.subscribe("cross", jest.fn())
            await start(server)
            // The worker subscribes in the background.
            await sleep(500)

            await server.emit(message("cross"))

            await waitFor(() => delivered.mock.calls.length === 1, 5_000)
          })

          it("rejects a notifier that is not Redis", () => {
            expect(() =>
              createInstance("worker", {
                ...moduleOptions,
                notifier: { type: "memory", url: "" } as never,
              })
            ).toThrow('{ type: "redis", url: "..." }')
          })
        })

        describe("metrics", () => {
          // Counters live for the process, which runs this suite once per mode.
          const measured = `measured-${separate ? "separate" : "same"}`
          const deep = `deep-${separate ? "separate" : "same"}`

          it("counts deliveries and failures per event and subscriber", async () => {
            eventBus.subscribe(measured, async () => undefined, {
              subscriberId: "measured-ok",
            })
            eventBus.subscribe(
              measured,
              async () => {
                throw new Error("boom")
              },
              { subscriberId: "measured-failing" }
            )
            await start(eventBus)

            await eventBus.emit(message(measured))

            await waitFor(async () => (await rows())[0]?.status === "dead")
            const deliveries = await metricPoints("event_bus.deliveries")
            expect(deliveries).toEqual(
              expect.arrayContaining([
                {
                  attributes: {
                    event_name: measured,
                    subscriber_id: "measured-ok",
                    outcome: "success",
                  },
                  value: 1,
                },
                {
                  attributes: {
                    event_name: measured,
                    subscriber_id: "measured-failing",
                    outcome: "failure",
                  },
                  value: 1,
                },
              ])
            )
            expect(await metricPoints("event_bus.dead_letters")).toEqual(
              expect.arrayContaining([
                { attributes: { event_name: measured }, value: 1 },
              ])
            )
          })

          it("reports depth and lag from the dispatcher's samples", async () => {
            const server = createInstance("server")
            server.subscribe(deep, jest.fn())
            await server.emit([message(deep), message(deep)])
            await knex.raw(
              `UPDATE event_bus_message SET available_at = now() - interval '5 seconds'`
            )

            // A pass samples the queue before delivering what it claimed.
            const bus = createInstance("worker", {
              ...moduleOptions,
              concurrency: 1,
              subscriberTimeoutMs: 10_000,
            })
            let open = false
            const waiting: Array<() => void> = []
            const release = () => {
              open = true
              waiting.splice(0).forEach((resolve) => resolve())
            }
            bus.subscribe(deep, () =>
              open
                ? Promise.resolve()
                : new Promise<void>((resolve) => waiting.push(resolve))
            )
            await start(bus)

            await waitFor(async () =>
              (await metricPoints("event_bus.queue.depth")).some(
                ({ attributes, value }) =>
                  (attributes as any).event_name === deep &&
                  (attributes as any).status === "pending" &&
                  value === 2
              )
            )
            const lag = await metricPoints("event_bus.queue.lag")
            expect(
              lag.find(
                ({ attributes }) => (attributes as any).event_name === deep
              )?.value
            ).toBeGreaterThanOrEqual(4_000)

            release()
            await waitFor(async () => (await rows()).length === 0, 10_000)
            // Once drained, depth reads 0 without another sample.
            await waitFor(async () =>
              (await metricPoints("event_bus.queue.depth")).some(
                ({ attributes, value }) =>
                  (attributes as any).event_name === deep &&
                  (attributes as any).status === "pending" &&
                  value === 0
              )
            )
          })
        })

        describe("emit", () => {
          it("stores one row per event, and none for events without a queued subscriber", async () => {
            eventBus.subscribe("with-subscriber", jest.fn())
            eventBus.subscribe("inline-only", jest.fn(), { inProcess: true })

            await eventBus.emit([
              message("with-subscriber"),
              message("without-subscriber"),
              message("inline-only"),
            ])

            const stored = await rows()
            expect(stored).toEqual([
              expect.objectContaining({
                event_name: "with-subscriber",
                status: "pending",
                attempts: 0,
                deliveries: 0,
                max_attempts: 1,
                owner: null,
              }),
            ])
          })

          it("runs in-process subscribers on the emitting instance without storing a row", async () => {
            const inProcess = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("inline-event", inProcess, { inProcess: true })

            await eventBus.emit(message("inline-event", { id: "1" }))

            await waitFor(() => inProcess.mock.calls.length === 1)
            expect(inProcess).toHaveBeenCalledWith(
              expect.objectContaining({
                name: "inline-event",
                data: { id: "1" },
              })
            )
            expect(await rows()).toHaveLength(0)
          })

          it("resolves attempts and backoff from message, emit and module options", async () => {
            const bus = createInstance("server", {
              ...moduleOptions,
              jobOptions: { attempts: 2, backoff: 100 },
            })
            bus.subscribe("*", jest.fn())

            await bus.emit(message("module-defaults"))
            await bus.emit(message("emit-options"), {
              attempts: 3,
              backoff: { type: "exponential", delay: 50 },
            })
            await bus.emit(
              { ...message("message-options"), options: { attempts: 4 } },
              { attempts: 3 }
            )

            const stored = await rows()
            expect(
              stored.map((row) => [
                row.event_name,
                row.max_attempts,
                row.backoff,
              ])
            ).toEqual([
              ["module-defaults", 2, 100],
              ["emit-options", 3, { type: "exponential", delay: 50 }],
              ["message-options", 4, 100],
            ])
          })
        })

        describe("emit options", () => {
          it("delivers a delayed event only once its delay has passed", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("delayed", subscriber)
            await start(eventBus)

            const emittedAt = Date.now()
            await eventBus.emit(message("delayed"), { delay: 600 })

            await sleep(300)
            expect(subscriber).not.toHaveBeenCalled()
            await waitFor(() => subscriber.mock.calls.length === 1)
            // Database and process clocks differ by a few milliseconds.
            expect(Date.now() - emittedAt).toBeGreaterThanOrEqual(580)
          })

          it("claims a lower priority number first, and internal events last", async () => {
            const delivered: string[] = []
            const bus = createInstance("worker", {
              ...moduleOptions,
              concurrency: 1,
            })
            bus.subscribe("*", async (event) => {
              delivered.push(event.name)
            })

            await bus.emit(message("internal"), { internal: true })
            await bus.emit(message("low"), { priority: 500 })
            await bus.emit(message("default"))
            await bus.emit({
              ...message("critical"),
              options: { priority: 10 },
            })
            await start(bus)

            await waitFor(() => delivered.length === 4)
            expect(delivered).toEqual([
              "critical",
              "default",
              "low",
              "internal",
            ])
          })

          it("drops an event whose job id or deduplication id is pending, and accepts it again once the first is delivered", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("dedup", subscriber)

            await eventBus.emit(message("dedup", { n: 1 }), { jobId: "x" })
            await eventBus.emit([
              { ...message("dedup", { n: 2 }), options: { jobId: "x" } },
              {
                ...message("dedup", { n: 3 }),
                options: { deduplication: { id: "x" } },
              },
              {
                ...message("dedup", { n: 4 }),
                options: { deduplication: { id: "x" } },
              },
            ])
            expect(
              (await rows()).map((row) => [row.data.n, row.dedup_id])
            ).toEqual([
              [1, "job:x"],
              [3, "dedup:x"],
            ])

            await start(eventBus)
            await waitFor(() => subscriber.mock.calls.length === 2)
            await waitFor(async () => (await rows()).length === 0)

            await eventBus.emit(message("dedup", { n: 5 }), { jobId: "x" })
            await waitFor(() => subscriber.mock.calls.length === 3)
            expect(subscriber.mock.calls[2][0].data).toEqual({ n: 5 })
          })

          it("doesn't let a dead letter hold its dedup id, and doesn't retry it while the id is pending", async () => {
            eventBus.subscribe("dedup-dead", jest.fn())
            await eventBus.emit(message("dedup-dead"), { jobId: "y" })
            await knex.raw(`UPDATE event_bus_message SET status = 'dead'`)
            const [dead] = await rows()

            await eventBus.emit(message("dedup-dead"), { jobId: "y" })
            expect(await rows()).toHaveLength(2)

            expect(await eventBus.retryDeadLetters([dead.id])).toEqual([])
            expect(
              (await rows()).find((row) => row.id === dead.id).status
            ).toBe("dead")
          })

          it("warns once about an option it ignores, and still stores the event", async () => {
            const warn = jest.fn()
            const bus = new PostgresEventBusService(
              {
                logger: { ...logger, warn },
                eventBusPostgresConnection: knex,
              },
              moduleOptions,
              { worker_mode: "server" } as any
            )
            bus.subscribe("ignored", jest.fn())

            await bus.emit(message("ignored"), { removeOnComplete: true })
            await bus.emit(message("ignored"), { removeOnComplete: 10 })

            expect(warn).toHaveBeenCalledTimes(1)
            expect(warn).toHaveBeenCalledWith(
              'The Postgres event bus ignores the emit option "removeOnComplete".'
            )
            expect(await rows()).toHaveLength(2)
          })
        })

        describe("grouped events", () => {
          const grouped = (
            name: string,
            eventGroupId: string,
            data: Record<string, unknown> = {}
          ) => {
            const event = message(name, data)
            event.metadata = { ...event.metadata, eventGroupId }
            return event
          }

          it("holds a group until it is released, then delivers it", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("grouped", subscriber)
            await start(eventBus)

            await eventBus.emit([
              grouped("grouped", "group-1", { id: "1" }),
              grouped("grouped", "group-1", { id: "2" }),
              grouped("grouped", "group-2", { id: "3" }),
              grouped("no-subscriber", "group-1"),
            ])
            await sleep(300)

            expect(subscriber).not.toHaveBeenCalled()
            expect((await rows()).map((row) => row.status)).toEqual([
              "grouped",
              "grouped",
              "grouped",
              "grouped",
            ])

            await eventBus.releaseGroupedEvents("group-1")

            await waitFor(() => subscriber.mock.calls.length === 2)
            // Delivered concurrently, so in either order.
            expect(subscriber.mock.calls.map(([event]) => event)).toEqual(
              expect.arrayContaining(
                ["1", "2"].map((id) =>
                  expect.objectContaining({
                    data: { id },
                    metadata: expect.objectContaining({
                      eventGroupId: "group-1",
                      published_at: expect.any(Date),
                    }),
                  })
                )
              )
            )
            // The event without a subscriber is dropped at release.
            await waitFor(async () => (await rows()).length === 1)
            expect((await rows())[0]).toEqual(
              expect.objectContaining({
                event_group_id: "group-2",
                status: "grouped",
              })
            )
          })

          it("clears a group, or only the named events of it", async () => {
            eventBus.subscribe("*", jest.fn())
            await eventBus.emit([
              grouped("a", "group-1"),
              grouped("b", "group-1"),
              grouped("a", "group-2"),
            ])

            await eventBus.clearGroupedEvents("group-1", { eventNames: ["a"] })
            expect(
              (await rows()).map((row) => [row.event_name, row.event_group_id])
            ).toEqual([
              ["b", "group-1"],
              ["a", "group-2"],
            ])

            await eventBus.clearGroupedEvents("group-1")
            expect(
              (await rows()).map((row) => [row.event_name, row.event_group_id])
            ).toEqual([["a", "group-2"]])

            await eventBus.releaseGroupedEvents("group-1")
            expect(await rows()).toHaveLength(1)
          })

          it("applies deduplication when a group is released", async () => {
            eventBus.subscribe("dedup", jest.fn())
            await eventBus.emit(message("dedup", { n: 1 }), { jobId: "z" })
            await eventBus.emit(
              [
                grouped("dedup", "group-1", { n: 2 }),
                grouped("dedup", "group-2", { n: 3 }),
                grouped("dedup", "group-2", { n: 4 }),
              ],
              { jobId: "z" }
            )
            // Grouped events don't hold a dedup id before their release.
            expect(await rows()).toHaveLength(4)

            await eventBus.releaseGroupedEvents("group-1")
            expect((await rows()).map((row) => row.data.n)).toEqual([1, 3, 4])

            await knex.raw(
              `DELETE FROM event_bus_message WHERE status = 'pending'`
            )
            await eventBus.releaseGroupedEvents("group-2")
            expect(
              (await rows()).map((row) => [row.data.n, row.status])
            ).toEqual([[3, "pending"]])
          })

          it("purges a group that was never released or cleared once it expires", async () => {
            eventBus.subscribe("*", jest.fn())
            await eventBus.emit([
              grouped("expired", "group-1"),
              grouped("kept", "group-2"),
            ])
            const [expired] = await rows()
            expect(
              new Date(expired.available_at).getTime() - Date.now()
            ).toBeGreaterThan(23 * 60 * 60 * 1000)
            await knex.raw(
              `UPDATE event_bus_message SET available_at = now() - interval '1 second'
             WHERE event_group_id = 'group-1'`
            )

            // The purge runs when the dispatcher starts, then hourly.
            await start(eventBus)

            await waitFor(async () => (await rows()).length === 1)
            expect((await rows())[0].event_name).toBe("kept")
          })
        })

        describe("delivery", () => {
          it("delivers an event and deletes its row", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("delivered", subscriber)
            await start(eventBus)

            await eventBus.emit(message("delivered", { id: "1" }))

            await waitFor(() => subscriber.mock.calls.length === 1)
            expect(subscriber).toHaveBeenCalledWith({
              name: "delivered",
              data: { id: "1" },
              metadata: expect.objectContaining({
                source: "test",
                object: "test",
                action: "created",
                created_at: expect.any(Date),
                published_at: expect.any(Date),
              }),
            })
            await waitFor(async () => (await rows()).length === 0)
          })

          it("delivers to wildcard subscribers", async () => {
            const wildcard = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("*", wildcard)
            await start(eventBus)

            await eventBus.emit([message("first"), message("second")])

            await waitFor(() => wildcard.mock.calls.length === 2)
            expect(
              wildcard.mock.calls.map(([event]) => event.name).sort()
            ).toEqual(["first", "second"])
          })

          it("does not deliver on a server instance", async () => {
            const server = createInstance("server")
            const subscriber = jest.fn().mockResolvedValue(undefined)
            server.subscribe("server-event", subscriber)
            await start(server)

            await server.emit(message("server-event"))
            await sleep(300)

            expect(subscriber).not.toHaveBeenCalled()
            expect(await rows()).toHaveLength(1)

            const worker = createInstance("worker")
            worker.subscribe("server-event", subscriber)
            await start(worker)
            await waitFor(() => subscriber.mock.calls.length === 1)
          })

          it("finds events emitted while it was stopped, by polling", async () => {
            const emitter = createInstance("server")
            emitter.subscribe("polled", jest.fn())
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("polled", subscriber)
            await start(eventBus)

            // Emitted from another instance, so nothing wakes this dispatcher.
            await emitter.emit(message("polled"))

            await waitFor(() => subscriber.mock.calls.length === 1)
          })
        })

        describe("retries", () => {
          it("retries only the subscribers that failed", async () => {
            const succeeds = jest.fn().mockResolvedValue(undefined)
            const failsOnce = jest
              .fn()
              .mockRejectedValueOnce(new Error("boom"))
              .mockResolvedValue(undefined)
            eventBus.subscribe("partial", succeeds, {
              subscriberId: "succeeds",
            })
            eventBus.subscribe("partial", failsOnce, {
              subscriberId: "fails-once",
            })
            await start(eventBus)

            await eventBus.emit(message("partial"), { attempts: 2 })

            await waitFor(() => failsOnce.mock.calls.length === 2)
            await waitFor(async () => (await rows()).length === 0)
            expect(succeeds).toHaveBeenCalledTimes(1)
          })

          it("schedules the retry after the backoff", async () => {
            const fails = jest.fn().mockRejectedValue(new Error("boom"))
            eventBus.subscribe("backoff", fails, { subscriberId: "fails" })
            await start(eventBus)

            await eventBus.emit(message("backoff"), {
              attempts: 3,
              backoff: { type: "fixed", delay: 60_000 },
            })

            await waitFor(() => fails.mock.calls.length === 1)
            await waitFor(async () => (await rows())[0]?.attempts === 1)
            const [row] = (
              await knex.raw(
                `SELECT attempts, owner, completed_subscriber_ids, last_error,
                    extract(epoch FROM available_at - updated_at) * 1000 AS delay_ms
             FROM event_bus_message`
              )
            ).rows
            expect(row).toEqual({
              attempts: 1,
              owner: null,
              completed_subscriber_ids: [],
              last_error: "fails: boom",
              delay_ms: "60000.000000",
            })
            await sleep(200)
            expect(fails).toHaveBeenCalledTimes(1)
          })

          it("waits an exponential backoff between attempts", async () => {
            const calls: number[] = []
            eventBus.subscribe(
              "exponential",
              async () => {
                calls.push(Date.now())
                throw new Error("boom")
              },
              { subscriberId: "fails" }
            )
            await start(eventBus)

            await eventBus.emit(message("exponential"), {
              attempts: 3,
              backoff: { type: "exponential", delay: 300 },
            })

            await waitFor(() => calls.length === 3)
            // Database and process clocks differ by a few milliseconds.
            expect(calls[1] - calls[0]).toBeGreaterThanOrEqual(280)
            expect(calls[2] - calls[1]).toBeGreaterThanOrEqual(580)
            expect(calls[2] - calls[1]).toBeLessThan(2_000)
          })
        })

        describe("dead letters", () => {
          it("keeps an event that exhausted its attempts, and retries only its failed subscribers", async () => {
            const succeeds = jest.fn().mockResolvedValue(undefined)
            let fail = true
            const flaky = jest.fn(async () => {
              if (fail) {
                throw new Error("down")
              }
            })
            eventBus.subscribe("dead", succeeds, { subscriberId: "succeeds" })
            eventBus.subscribe("dead", flaky, { subscriberId: "flaky" })
            await start(eventBus)

            await eventBus.emit(message("dead", { id: "1" }), { attempts: 2 })

            await waitFor(async () => (await rows())[0]?.status === "dead")
            expect(flaky).toHaveBeenCalledTimes(2)
            expect(succeeds).toHaveBeenCalledTimes(1)

            const deadLetters = await eventBus.listDeadLetters()
            expect(deadLetters).toEqual([
              {
                id: expect.stringMatching(/^evbus_/),
                name: "dead",
                data: { id: "1" },
                metadata: expect.objectContaining({ source: "test" }),
                attempts: 2,
                completed_subscriber_ids: ["succeeds"],
                last_error: "flaky: down",
                failed_at: expect.any(Date),
              },
            ])
            expect(
              await eventBus.listDeadLetters({ eventName: "other" })
            ).toEqual([])

            fail = false
            expect(
              await eventBus.retryDeadLetters([
                deadLetters[0].id,
                "evbus_unknown",
              ])
            ).toEqual([deadLetters[0].id])

            await waitFor(() => flaky.mock.calls.length === 3)
            await waitFor(async () => (await rows()).length === 0)
            expect(succeeds).toHaveBeenCalledTimes(1)
          })

          it("fails an attempt whose subscriber times out, without stalling other events", async () => {
            const hangs = jest.fn(() => new Promise<void>(() => {}))
            const other = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("hangs", hangs, { subscriberId: "hangs" })
            eventBus.subscribe("other", other)
            await start(eventBus)

            await eventBus.emit(message("hangs"))
            await waitFor(() => hangs.mock.calls.length === 1)
            await eventBus.emit(message("other"))

            await waitFor(() => other.mock.calls.length === 1)
            await waitFor(async () => (await rows())[0]?.status === "dead")
            const [deadLetter] = await eventBus.listDeadLetters()
            expect(deadLetter.last_error).toBe(
              "hangs: Subscriber timed out after 500ms"
            )
          })

          it("purges dead letters older than 30 days", async () => {
            eventBus.subscribe("old", jest.fn())
            await eventBus.emit([message("old"), message("old")])
            const [old, recent] = await rows()
            await knex.raw(
              `UPDATE event_bus_message SET status = 'dead',
             available_at = now() - CASE WHEN id = ? THEN interval '31 days' ELSE interval '29 days' END`,
              [old.id]
            )

            // The purge runs when the dispatcher starts, then hourly.
            await start(eventBus)

            await waitFor(async () => (await rows()).length === 1)
            expect((await rows())[0].id).toBe(recent.id)
          })
        })

        describe("several dispatchers", () => {
          it("delivers each event once across dispatchers", async () => {
            const delivered: string[] = []
            const buses = [createInstance(), createInstance(), createInstance()]
            for (const bus of buses) {
              bus.subscribe("shared", async (event) => {
                await sleep(5)
                delivered.push((event.data as { id: string }).id)
              })
              await start(bus)
            }

            const ids = Array.from({ length: 100 }, (_, i) => String(i))
            await buses[0].emit(ids.map((id) => message("shared", { id })))

            await waitFor(() => delivered.length >= ids.length)
            await sleep(300)
            expect(delivered.sort()).toEqual([...ids].sort())
            expect(await rows()).toHaveLength(0)
          })

          it("never claims a row another dispatcher holds a lease on", async () => {
            let release!: () => void
            const held = new Promise<void>((resolve) => (release = resolve))
            const first = createInstance("worker", {
              ...moduleOptions,
              subscriberTimeoutMs: 30_000,
            })
            const firstSubscriber = jest.fn(() => held)
            first.subscribe("leased", firstSubscriber)
            await start(first)

            await first.emit(message("leased"))
            await waitFor(() => firstSubscriber.mock.calls.length === 1)

            const second = createInstance("worker")
            const secondSubscriber = jest.fn().mockResolvedValue(undefined)
            second.subscribe("leased", secondSubscriber)
            await start(second)
            await sleep(500)

            expect(secondSubscriber).not.toHaveBeenCalled()
            const [row] = await rows()
            expect(row.owner).toEqual(expect.stringMatching(/^evbus_/))
            expect(row.deliveries).toBe(1)

            release()
            await waitFor(async () => (await rows()).length === 0)
            expect(secondSubscriber).not.toHaveBeenCalled()
          })
        })

        describe("crashes", () => {
          // A row a dispatcher claimed and never finished: its process died.
          const leaveClaimed = async (
            deliveries: number,
            leaseEndsInMs = 0
          ) => {
            await knex.raw(
              `UPDATE event_bus_message
             SET owner = 'evbus_crashed', deliveries = ?,
                 available_at = now() + (? * interval '1 millisecond')`,
              [deliveries, leaseEndsInMs]
            )
          }

          it("delivers a crashed delivery again once its lease expires", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("crashed", subscriber)
            await eventBus.emit(message("crashed"))
            await leaveClaimed(1, 500)
            const leaseEnd = Date.now() + 500

            await start(eventBus)

            await waitFor(() => subscriber.mock.calls.length === 1)
            expect(Date.now()).toBeGreaterThanOrEqual(leaseEnd - 50)
            await waitFor(async () => (await rows()).length === 0)
          })

          it("redelivers a message whose lease expired fewer than 3 times", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("crashed", subscriber)
            await eventBus.emit(message("crashed"))
            await leaveClaimed(2)

            await start(eventBus)

            await waitFor(() => subscriber.mock.calls.length === 1)
          })

          it("makes a message dead once its lease expired 3 times, without running its subscribers", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("poison", subscriber)
            await eventBus.emit(message("poison"))
            await leaveClaimed(3)

            await start(eventBus)

            await waitFor(async () => (await rows())[0]?.status === "dead")
            expect(subscriber).not.toHaveBeenCalled()
            const [deadLetter] = await eventBus.listDeadLetters()
            expect(deadLetter).toEqual(
              expect.objectContaining({
                name: "poison",
                attempts: 0,
                last_error:
                  "The lease expired 3 times without the delivery finishing",
              })
            )
          })
        })

        describe("ordering keys", () => {
          const keyed = (
            name: string,
            orderingKey: string,
            data: Record<string, unknown> = {}
          ) => ({ ...message(name, data), options: { orderingKey } })

          const queueOf = async (key: string) =>
            (
              await knex.raw(
                `SELECT status, ordering_seq, data FROM event_bus_message
               WHERE ordering_key = ? ORDER BY ordering_seq`,
                [key]
              )
            ).rows

          it("makes the first event of a key pending and queues the rest behind it, in emit order", async () => {
            eventBus.subscribe("*", jest.fn())

            await eventBus.emit([
              keyed("a", "k1", { n: 1 }),
              keyed("a", "k2", { n: 1 }),
              keyed("a", "k1", { n: 2 }),
              message("unkeyed"),
            ])
            await eventBus.emit(keyed("a", "k1", { n: 3 }))

            expect(
              (await queueOf("k1")).map((row) => [
                row.status,
                row.ordering_seq,
                row.data.n,
              ])
            ).toEqual([
              ["pending", 1, 1],
              ["waiting", 2, 2],
              ["waiting", 3, 3],
            ])
            expect((await queueOf("k2")).map((row) => row.status)).toEqual([
              "pending",
            ])
            expect(
              (await rows()).find((row) => row.event_name === "unkeyed")
            ).toEqual(
              expect.objectContaining({ status: "pending", ordering_key: null })
            )
          })

          it("never has two events of a key in flight across dispatchers, and keeps each key's order through retries", async () => {
            const KEYS = 50
            const PER_KEY = 20
            const inFlight = new Set<string>()
            const overlaps: string[] = []
            const delivered = new Map<string, number[]>()
            const failedOnce = new Set<string>()
            let unkeyed = 0
            let maxUnkeyedInFlight = 0
            let unkeyedInFlight = 0

            const subscriber = async (event) => {
              const { key, n } = event.data as { key?: string; n: number }
              if (!key) {
                unkeyedInFlight++
                maxUnkeyedInFlight = Math.max(
                  maxUnkeyedInFlight,
                  unkeyedInFlight
                )
                await sleep(20)
                unkeyedInFlight--
                unkeyed++
                return
              }
              if (inFlight.has(key)) {
                overlaps.push(`${key}:${n}`)
              }
              inFlight.add(key)
              try {
                await sleep(Math.random() * 3)
                // A quarter of the events fail their first attempt.
                const id = `${key}:${n}`
                if (!failedOnce.has(id) && Math.random() < 0.25) {
                  failedOnce.add(id)
                  throw new Error(`fails ${id} once`)
                }
                delivered.set(key, [...(delivered.get(key) ?? []), n])
              } finally {
                inFlight.delete(key)
              }
            }

            const dispatchers = Array.from({ length: 4 }, () =>
              createInstance("worker", { ...moduleOptions, concurrency: 5 })
            )
            const emitters = Array.from({ length: 3 }, () =>
              createInstance("server")
            )
            for (const bus of [...dispatchers, ...emitters]) {
              bus.subscribe("ordered", subscriber, { subscriberId: "ordered" })
            }
            await Promise.all(dispatchers.map(start))

            // Each key's events are emitted one after another, from one emitter,
            // while the keys are emitted concurrently and already delivered.
            await Promise.all([
              ...Array.from({ length: KEYS }, async (_, k) => {
                const emitter = emitters[k % emitters.length]
                for (let n = 0; n < PER_KEY; n++) {
                  await emitter.emit(
                    keyed("ordered", `key_${k}`, { key: `key_${k}`, n }),
                    {
                      attempts: 3,
                    }
                  )
                }
              }),
              emitters[0].emit(
                Array.from({ length: 20 }, (_, n) => message("ordered", { n }))
              ),
            ])

            await waitFor(
              () =>
                [...delivered.values()].reduce(
                  (sum, ns) => sum + ns.length,
                  0
                ) ===
                  KEYS * PER_KEY && unkeyed === 20,
              30_000
            )
            await waitFor(async () => (await rows()).length === 0)

            expect(overlaps).toEqual([])
            expect(failedOnce.size).toBeGreaterThan(0)
            const expected = Array.from({ length: PER_KEY }, (_, n) => n)
            for (let k = 0; k < KEYS; k++) {
              expect(delivered.get(`key_${k}`)).toEqual(expected)
            }
            expect(maxUnkeyedInFlight).toBeGreaterThan(1)
          })

          it("holds back a key behind a retrying event, but not other events", async () => {
            const delivered: string[] = []
            let failed = false
            eventBus.subscribe("*", async (event) => {
              const { n } = event.data as { n: string }
              if (n === "first" && !failed) {
                failed = true
                throw new Error("fails once")
              }
              delivered.push(n)
            })
            await start(eventBus)

            await eventBus.emit(keyed("retrying", "k", { n: "first" }), {
              attempts: 2,
              backoff: 600,
            })
            await eventBus.emit(keyed("retrying", "k", { n: "second" }))
            await eventBus.emit(message("unkeyed", { n: "unkeyed" }))

            await waitFor(() => delivered.includes("unkeyed"))
            await sleep(300)
            expect(delivered).toEqual(["unkeyed"])
            await waitFor(() => delivered.length === 3)
            expect(delivered).toEqual(["unkeyed", "first", "second"])
          })

          it("holds back a key behind a delayed event", async () => {
            const delivered: string[] = []
            eventBus.subscribe("*", async (event) => {
              delivered.push((event.data as { n: string }).n)
            })
            await start(eventBus)

            await eventBus.emit(keyed("delayed", "k", { n: "delayed" }), {
              delay: 500,
            })
            await eventBus.emit(keyed("delayed", "k", { n: "next" }))
            await eventBus.emit(keyed("delayed", "other", { n: "other key" }))

            await waitFor(() => delivered.includes("other key"))
            await sleep(200)
            expect(delivered).toEqual(["other key"])
            await waitFor(() => delivered.length === 3)
            expect(delivered).toEqual(["other key", "delayed", "next"])
          })

          it("lets a key continue once an event of it is dead, and queues the retried dead letter at the end of the key", async () => {
            const delivered: string[] = []
            let failing = true
            eventBus.subscribe(
              "*",
              async (event) => {
                const { n } = event.data as { n: string }
                if (n === "poison" && failing) {
                  throw new Error("always fails")
                }
                delivered.push(n)
              },
              { subscriberId: "sub" }
            )
            await start(eventBus)

            await eventBus.emit([
              keyed("dead", "k", { n: "poison" }),
              keyed("dead", "k", { n: "after" }),
            ])

            await waitFor(() => delivered.length === 1)
            expect(delivered).toEqual(["after"])
            const [deadLetter] = await eventBus.listDeadLetters()
            expect(deadLetter.data).toEqual({ n: "poison" })

            // A later event is pending when the dead letter is retried, so the
            // dead letter goes after it.
            await (eventBus as any).__hooks.onApplicationPrepareShutdown()
            await eventBus.emit(keyed("dead", "k", { n: "later" }))
            failing = false
            expect(await eventBus.retryDeadLetters([deadLetter.id])).toEqual([
              deadLetter.id,
            ])
            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([
              ["pending", "later"],
              ["waiting", "poison"],
            ])

            await start(eventBus)
            await waitFor(() => delivered.length === 3)
            expect(delivered).toEqual(["after", "later", "poison"])
          })

          it("orders events by when the bus received them, also when emitted concurrently, with one head per key", async () => {
            const emitters = Array.from({ length: 5 }, () =>
              createInstance("server")
            )
            emitters.forEach((bus) => bus.subscribe("*", jest.fn()))

            await Promise.all(
              emitters.flatMap((bus, e) =>
                Array.from({ length: 20 }, (_, n) =>
                  bus.emit(keyed("concurrent", "hot", { e, n }))
                )
              )
            )

            const queue = await queueOf("hot")
            expect(queue).toHaveLength(100)
            expect(
              queue.filter((row) => row.status === "pending")
            ).toHaveLength(1)
            expect(queue[0].status).toEqual("pending")
            expect(queue.map((row) => row.ordering_seq)).toEqual(
              Array.from({ length: 100 }, (_, i) => i + 1)
            )
            // The emits are concurrent, so they can be received in any order,
            // but each is queued once.
            expect(
              new Set(queue.map((row) => `${row.data.e}:${row.data.n}`)).size
            ).toEqual(100)
          })

          it("drops an event whose dedup id a waiting event holds", async () => {
            eventBus.subscribe("*", jest.fn())

            await eventBus.emit(keyed("dedup", "k", { n: 1 }))
            await eventBus.emit(keyed("dedup", "k", { n: 2 }), { jobId: "x" })
            await eventBus.emit(keyed("dedup", "k", { n: 3 }), { jobId: "x" })
            await eventBus.emit(message("dedup", { n: 4 }), { jobId: "x" })

            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([
              ["pending", 1],
              ["waiting", 2],
            ])
            expect(await rows()).toHaveLength(2)
          })

          it("doesn't let an unreleased group hold a key, and queues a released group at the end of its key", async () => {
            const delivered: string[] = []
            eventBus.subscribe("*", async (event) => {
              delivered.push((event.data as { n: string }).n)
            })

            await eventBus.emit({
              ...keyed("grouped", "k", { n: "grouped 1" }),
              metadata: { eventGroupId: "group" },
            })
            await eventBus.emit({
              ...keyed("grouped", "k", { n: "grouped 2" }),
              metadata: { eventGroupId: "group" },
            })
            await eventBus.emit(keyed("grouped", "k", { n: "emitted after" }))
            await start(eventBus)
            await waitFor(() => delivered.length === 1)

            await (eventBus as any).__hooks.onApplicationPrepareShutdown()
            await eventBus.emit(keyed("grouped", "k", { n: "pending" }))
            await eventBus.releaseGroupedEvents("group")
            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([
              ["pending", "pending"],
              ["waiting", "grouped 1"],
              ["waiting", "grouped 2"],
            ])

            await start(eventBus)
            await waitFor(() => delivered.length === 4)
            expect(delivered).toEqual([
              "emitted after",
              "pending",
              "grouped 1",
              "grouped 2",
            ])
          })

          it("gives a head to a key left without one when the dispatcher starts", async () => {
            const delivered: number[] = []
            eventBus.subscribe("*", async (event) => {
              delivered.push((event.data as { n: number }).n)
            })
            await eventBus.emit([
              keyed("stranded", "k", { n: 1 }),
              keyed("stranded", "k", { n: 2 }),
              keyed("stranded", "k", { n: 3 }),
            ])
            await knex.raw(
              `DELETE FROM event_bus_message WHERE status = 'pending'`
            )

            await start(eventBus)

            await waitFor(() => delivered.length === 2)
            expect(delivered).toEqual([2, 3])
          })
        })
      })
    },
  })
}

providerSuite("same database")
providerSuite("separate database")
