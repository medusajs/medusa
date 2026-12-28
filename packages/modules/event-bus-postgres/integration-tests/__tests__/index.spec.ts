import {
  Modules,
  ModulesSdkUtils,
  composeMessage,
  EventPriority,
} from "@medusajs/framework/utils"
import {
  moduleIntegrationTestRunner,
  TestDatabaseUtils,
} from "@medusajs/test-utils"
import { metrics } from "@medusajs/framework/opentelemetry/api"
import {
  AggregationTemporality,
  MeterProvider,
  MetricReader,
} from "@opentelemetry/sdk-metrics"
import Redis from "ioredis"
import { setTimeout as sleep } from "node:timers/promises"
import { fromKnex } from "@medusajs/framework/utils/distributed-dispatcher"
import PostgresEventBusService from "../../src/services/event-bus-postgres"
import {
  CLAIM_MESSAGES,
  COUNT_QUEUED,
  DELETE_DELIVERED,
  LIST_QUEUED,
  LOCK_ORDERING_KEYS,
  MARK_DEAD,
  QUEUE_SUMMARY,
  RECORD_FAILURE,
  RELEASE_HELD,
} from "../../src/services/sql"
import {
  OrderingLockTimeoutError,
  withOrderingKeys,
} from "../../src/services/ordering"
import { EventBusPostgresModuleOptions } from "../../src/types"

jest.setTimeout(60_000)

const baseOptions: EventBusPostgresModuleOptions = {
  pollIntervalMs: 50,
  subscriberTimeoutMs: 500,
}

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379"
const WAKE_LOCK_HELD_MS = 10_000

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
  // What doesn't depend on where events are stored runs in the app database
  // only.
  const sameDatabaseOnly = (name: string, suite: () => void) => {
    if (!separate) {
      describe(name, suite)
    }
  }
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

        // Claims as a dispatcher would, without delivering.
        const claimDue = async () =>
          (
            await fromKnex(knex).query(CLAIM_MESSAGES, [
              "evbus_probe",
              30_000,
              10,
            ])
          ).rows

        // How long after it was written a row is due, in milliseconds.
        const dueAfterMs = async () =>
          (
            await knex.raw(
              `SELECT extract(epoch FROM available_at - updated_at) * 1000 AS ms
             FROM event_bus_message ORDER BY id`
            )
          ).rows.map((row: { ms: string }) => Math.round(Number(row.ms)))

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

        if (separate) {
          it("claims from its own database when it has only a connection to it", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            // As the loader registers `database: { connection }`: the app's
            // config names the app's database, not this one.
            const bus = new PostgresEventBusService(
              {
                logger,
                eventBusPostgresConnection: knex,
                eventBusPostgresConfig: {
                  projectConfig: { databaseUrl: dbConfig.clientUrl },
                } as any,
                eventBusPostgresOwnDatabase: true,
              },
              moduleOptions,
              { worker_mode: "worker" } as any
            )
            instances.push(bus)
            bus.subscribe("own-connection", subscriber)
            await start(bus)

            await bus.emit(message("own-connection"))

            await waitFor(() => subscriber.mock.calls.length === 1)
          })
        }

        describe("idle mode", () => {
          const IDLE_MS = 60_000
          let pool: ReturnType<typeof ModulesSdkUtils.acquireDispatcherPool>
          let queries = 0
          const count = () => {
            queries++
          }

          // The dispatcher pool is shared per database, so this is the pool the
          // instances under test claim with. Emits go through `knex`.
          beforeEach(() => {
            pool = ModulesSdkUtils.acquireDispatcherPool(undefined, knex)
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
            // Twenty times the active poll interval. The maintenance cadence
            // is covered on a fake clock in dispatcher.spec.ts.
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

            // Emitted where nothing wakes the worker, so it stays pending.
            const server = createInstance("server")
            server.subscribe("*", jest.fn())
            await server.emit(message("from-server"))
            expect((await rows()).map((row) => row.status)).toEqual(["pending"])

            await worker.emit(message("from-worker"))

            await waitFor(() => delivered.length === 2)
            expect(delivered.sort()).toEqual(["from-server", "from-worker"])
          })
        })

        sameDatabaseOnly("Redis wakes", () => {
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
            await (worker as any).wakesSubscribed()

            await server.emit(message("cross"))

            await waitFor(() => delivered.mock.calls.length === 1, 5_000)
          })

          it("wakes another worker when the first one's slots are full", async () => {
            const options = {
              ...moduleOptions,
              concurrency: 1,
              idlePollIntervalMs: 60_000,
              // Longer than the test waits, so nothing times out.
              subscriberTimeoutMs: 30_000,
              notifier: { type: "redis" as const, url: REDIS_URL },
            }
            const held: (() => void)[] = []
            const running = new Set<PostgresEventBusService>()
            const workers = [0, 1].map(() => {
              const worker = createInstance("worker", options)
              worker.subscribe(
                "burst",
                () =>
                  new Promise<void>((resolve) => {
                    running.add(worker)
                    held.push(resolve)
                  })
              )
              // Longer than the test waits: the other worker wins the
              // forwarded wake only if the first released its claim.
              ;(worker as any).wakeLockMs_ = WAKE_LOCK_HELD_MS
              return worker
            })
            const redis = new Redis(REDIS_URL)
            const lock = `${ModulesSdkUtils.databaseChannel("workflow_engine", undefined, knex)}:wake-lock:event_bus`
            // The pool the workers claim with, shared per database.
            const pool = ModulesSdkUtils.acquireDispatcherPool(undefined, knex)
            let queries = 0
            const count = () => {
              queries++
            }
            ;(pool.value as any).on("query", count)
            try {
              for (const worker of workers) {
                await start(worker)
                await (worker as any).wakesSubscribed()
              }
              // Until both workers' first pass and look-ahead ran: one that
              // saw the burst would claim it on its own after a second.
              for (let last = -1; last !== queries; await sleep(200)) {
                last = queries
              }
              const server = createInstance("server", options)
              server.subscribe("burst", jest.fn())
              await start(server)

              // One wake from the server: the worker that takes it fills its
              // only slot and wakes the other.
              await server.emit([message("burst"), message("burst")])

              await waitFor(() => running.size === 2, 2_000)
              held.forEach((resolve) => resolve())
              await waitFor(async () => (await rows()).length === 0)
            } finally {
              ;(pool.value as any).off("query", count)
              await pool.release()
              await redis.del(lock)
              redis.disconnect()
            }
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

        describe("stored events", () => {
          const fails = (message: string) => async () => {
            throw new Error(message)
          }
          const die = async (name: string, count = 1) => {
            const before = (await rows()).filter(
              ({ status }) => status === "dead"
            ).length
            await eventBus.emit(
              Array.from({ length: count }, (_, index) =>
                message(name, { index })
              )
            )
            await waitFor(
              async () =>
                (await rows()).filter(({ status }) => status === "dead")
                  .length ===
                before + count
            )
          }

          it("lists failed events with the error of each subscriber, without the payload", async () => {
            eventBus.subscribe("mixed", async () => undefined, {
              subscriberId: "ok",
            })
            eventBus.subscribe("mixed", fails("down"), { subscriberId: "erp" })
            eventBus.subscribe("mixed", fails("no id"))
            await start(eventBus)
            await die("mixed")

            const [[event], count] = await eventBus.listAndCountFailedEvents()

            expect(count).toBe(1)
            expect(event).toEqual({
              id: expect.stringMatching(/^evbus_/),
              name: "mixed",
              attempts: 1,
              max_attempts: 1,
              ordering_key: null,
              completed_subscriber_ids: ["ok"],
              errors: expect.arrayContaining([
                {
                  subscriber_id: "erp",
                  message: "down",
                  stack: expect.stringContaining("Error: down"),
                },
                {
                  subscriber_id: null,
                  message: "no id",
                  stack: expect.any(String),
                },
              ]),
              last_error: expect.stringContaining("erp: down"),
              missing_subscriber_ids: [],
              can_retry: true,
              created_at: expect.any(Date),
              failed_at: expect.any(Date),
              expires_at: new Date(
                event.failed_at.getTime() + 30 * 24 * 60 * 60 * 1000
              ),
            })
            expect(await eventBus.retrieveFailedEvent(event.id)).toEqual(
              expect.objectContaining({
                data: { index: 0 },
                metadata: expect.objectContaining({ source: "test" }),
              })
            )
            await expect(
              eventBus.retrieveFailedEvent("evbus_none")
            ).rejects.toThrow("was not found")
          })

          it("keeps an error that Postgres couldn't store as it is", async () => {
            const cut = `${"x".repeat(1999)}\u{1F600}`
            eventBus.subscribe("odd", fails(`\0${cut}`), {
              subscriberId: "odd",
            })
            await start(eventBus)
            await die("odd")

            const [[event]] = await eventBus.listAndCountFailedEvents()
            expect(event.errors[0].message).toMatch(/^x+/)
          })

          it("filters failed events by name, subscriber and time, and pages them", async () => {
            eventBus.subscribe("a", fails("a"), { subscriberId: "first" })
            eventBus.subscribe("b", fails("b"), { subscriberId: "second" })
            await start(eventBus)
            await die("a", 3)
            await die("b")

            const names = async (
              ...args: Parameters<typeof eventBus.listAndCountFailedEvents>
            ) => {
              const [events, count] = await eventBus.listAndCountFailedEvents(
                ...args
              )
              return [events.map(({ name }) => name), count]
            }

            expect(await names({}, { take: 2 })).toEqual([["b", "a"], 4])
            expect(await names({}, { take: 2, skip: 3 })).toEqual([["a"], 4])
            expect(await names({}, { take: 1, order: "ASC" })).toEqual([
              ["a"],
              4,
            ])
            expect(await names({ name: "b" })).toEqual([["b"], 1])
            expect(await names({ subscriber_id: ["second"] })).toEqual([
              ["b"],
              1,
            ])
            expect(
              await names({
                failed_at: { $gt: new Date(Date.now() + 60_000).toISOString() },
              })
            ).toEqual([[], 0])
            expect(await eventBus.countFailedEventsBySubscriber()).toEqual({
              first: 3,
              second: 1,
            })
          })

          it("retries failed events, but not one whose subscriber is gone", async () => {
            let down = true
            const flaky = jest.fn(async () => {
              if (down) {
                throw new Error("down")
              }
            })
            const removed = fails("gone")
            eventBus.subscribe("flaky", flaky, { subscriberId: "flaky" })
            eventBus.subscribe("legacy", removed, { subscriberId: "legacy" })
            await start(eventBus)
            await die("flaky", 2)
            await die("legacy")
            eventBus.unsubscribe("legacy", removed, { subscriberId: "legacy" })
            // Another subscriber of the event doesn't make up for it.
            const other = jest.fn(async () => undefined)
            eventBus.subscribe("legacy", other, { subscriberId: "other" })

            expect(await eventBus.previewFailedEventsRetry({})).toEqual({
              count: 3,
              retryable_count: 2,
              missing_subscriber_ids: ["legacy"],
              dropped_subscriber_ids: [],
              unverified_count: 0,
            })
            down = false
            expect(await eventBus.retryFailedEvents({})).toEqual({
              retried_count: 2,
              skipped_count: 1,
              error: null,
            })

            await waitFor(async () => (await rows()).length === 1)
            expect(flaky).toHaveBeenCalledTimes(4)
            expect(other).not.toHaveBeenCalled()
            const [[left]] = await eventBus.listAndCountFailedEvents()
            expect(left).toEqual(
              expect.objectContaining({
                name: "legacy",
                can_retry: false,
                missing_subscriber_ids: ["legacy"],
              })
            )
          })

          it("tells which removed subscribers a retry drops the event for", async () => {
            const removed = fails("gone")
            eventBus.subscribe("both", fails("down"), { subscriberId: "email" })
            eventBus.subscribe("both", removed, { subscriberId: "legacy" })
            await start(eventBus)
            await die("both")
            eventBus.unsubscribe("both", removed, { subscriberId: "legacy" })

            expect(await eventBus.previewFailedEventsRetry({})).toEqual({
              count: 1,
              retryable_count: 1,
              missing_subscriber_ids: [],
              dropped_subscriber_ids: ["legacy"],
              unverified_count: 0,
            })
          })

          it("warns a server that can't tell whether an unnamed subscriber is gone, and keeps the event elsewhere", async () => {
            const onlyOnWorkers = fails("down")
            eventBus.subscribe("indexed", onlyOnWorkers)
            await start(eventBus)
            await die("indexed")
            const preview = { count: 1, missing_subscriber_ids: [] }
            expect(await eventBus.previewFailedEventsRetry({})).toEqual(
              expect.objectContaining({
                ...preview,
                retryable_count: 1,
                unverified_count: 0,
              })
            )

            const server = createInstance("server")
            expect(await server.previewFailedEventsRetry({})).toEqual(
              expect.objectContaining({
                ...preview,
                retryable_count: 1,
                unverified_count: 1,
              })
            )
            expect(
              (await server.listAndCountFailedEvents())[0][0].can_retry
            ).toBe(true)

            // This one would deliver it, to nobody.
            const [descriptor] =
              eventBus.eventToSubscribersMap.get("indexed") ?? []
            eventBus.unsubscribe("indexed", onlyOnWorkers, {
              subscriberId: descriptor.id,
            })
            expect(await eventBus.retryFailedEvents({})).toEqual({
              retried_count: 0,
              skipped_count: 1,
              error: null,
            })
            expect(await rows()).toHaveLength(1)
          })

          it("tells the subscribers of events that failed before their errors were stored apart", async () => {
            const ULID = "01KD2M8P4T7ZQ0000000000000"
            const failed = async (name: string, lastError: string) =>
              knex.raw(
                `INSERT INTO event_bus_message
                   (id, event_name, status, attempts, available_at, last_error)
                 VALUES (?, ?, 'dead', 1, now(), ?)`,
                [name, name, lastError]
              )
            await failed("removed", "legacy: down\nError: caused by this")
            await failed("partly", "legacy: down\nemail: 429")
            await failed("unnamed", `unnamed-${ULID}: down`)
            await failed("crashed", "The lease expired 3 times")
            for (const name of ["removed", "partly", "unnamed", "crashed"]) {
              eventBus.subscribe(name, async () => undefined, {
                subscriberId: name === "partly" ? "email" : "other",
              })
            }

            const [events] = await eventBus.listAndCountFailedEvents()
            const byName = Object.fromEntries(
              events.map(({ name, errors, can_retry }) => [
                name,
                {
                  can_retry,
                  errors: errors.map((error) => [
                    error.subscriber_id,
                    error.message,
                  ]),
                },
              ])
            )
            expect(byName).toEqual({
              removed: {
                can_retry: false,
                errors: [["legacy", "down\nError: caused by this"]],
              },
              partly: {
                can_retry: true,
                errors: [
                  ["legacy", "down"],
                  ["email", "429"],
                ],
              },
              unnamed: { can_retry: false, errors: [[null, "down"]] },
              crashed: { can_retry: true, errors: [] },
            })
            expect(await eventBus.previewFailedEventsRetry({})).toEqual({
              count: 4,
              retryable_count: 2,
              missing_subscriber_ids: ["legacy"],
              dropped_subscriber_ids: ["legacy"],
              unverified_count: 0,
            })

            const names = async (subscriber_id: string) =>
              (await eventBus.listAndCountFailedEvents({ subscriber_id }))[0]
                .map(({ name }) => name)
                .sort()
            expect(await names("legacy")).toEqual(["partly", "removed"])
            expect(await names("email")).toEqual(["partly"])
            expect(await eventBus.countFailedEventsBySubscriber()).toEqual({
              legacy: 2,
            })
          })

          it("records the failure of an error whose message isn't text", async () => {
            const ok = jest.fn(async () => undefined)
            eventBus.subscribe("odd", ok, { subscriberId: "ok" })
            eventBus.subscribe(
              "odd",
              async () => {
                throw Object.assign(new Error(), { message: { code: 429 } })
              },
              { subscriberId: "api" }
            )
            await start(eventBus)
            await die("odd")

            const [[event]] = await eventBus.listAndCountFailedEvents()
            expect(event.completed_subscriber_ids).toEqual(["ok"])
            expect(event.errors).toEqual([
              expect.objectContaining({
                subscriber_id: "api",
                message: "[object Object]",
              }),
            ])
          })

          it("retries the other batches when one fails, and reports the counts", async () => {
            eventBus.subscribe("many", fails("down"), { subscriberId: "many" })
            await knex.raw(
              `INSERT INTO event_bus_message
                 (id, event_name, status, attempts, available_at, subscriber_errors)
               SELECT 'evbus_' || lpad(n::text, 5, '0'), 'many', 'dead', 1, now(),
                 '[{"subscriber_id":"many","message":"down","stack":null}]'
               FROM generate_series(1, 1100) n`
            )
            const retry = eventBus.retryDeadLetters.bind(eventBus)
            const spy = jest
              .spyOn(eventBus, "retryDeadLetters")
              .mockImplementationOnce(retry)
              .mockRejectedValueOnce(new Error("lock timeout"))
              .mockImplementation(retry)

            expect(await eventBus.retryFailedEvents({})).toEqual({
              retried_count: 600,
              skipped_count: 500,
              // Not the error itself, which could be the database's.
              error: expect.stringContaining("server's logs"),
            })

            await knex.raw(`UPDATE event_bus_message SET status = 'dead'`)
            spy
              .mockRejectedValueOnce(new OrderingLockTimeoutError(["hot"]))
              .mockImplementation(retry)
            expect((await eventBus.retryFailedEvents({})).error).toContain(
              "timed out waiting for the lock"
            )
            await knex.raw(`UPDATE event_bus_message SET status = 'dead'`)

            spy.mockReset().mockRejectedValue(new Error("lock timeout"))
            await expect(eventBus.retryFailedEvents({})).rejects.toThrow(
              "lock timeout"
            )
            spy.mockRestore()
          })

          it("retries more events than one batch, each once though they fail again", async () => {
            const failing = jest.fn(fails("still down"))
            eventBus.subscribe("many", failing, { subscriberId: "many" })
            await knex.raw(
              `INSERT INTO event_bus_message
                 (id, event_name, status, attempts, available_at, subscriber_errors)
               SELECT 'evbus_' || lpad(n::text, 5, '0'), 'many', 'dead', 1, now(),
                 '[{"subscriber_id":"many","message":"down","stack":null}]'
               FROM generate_series(1, 1100) n`
            )
            await start(eventBus)

            expect(await eventBus.retryFailedEvents({ name: "many" })).toEqual({
              retried_count: 1100,
              skipped_count: 0,
              error: null,
            })
            await waitFor(() => failing.mock.calls.length >= 1100, 30_000)
            await sleep(200)
            expect(failing).toHaveBeenCalledTimes(1100)
          })

          it("keeps the last errors of a retried event until its next attempt", async () => {
            eventBus.subscribe("kept", fails("first"), { subscriberId: "kept" })
            await start(eventBus)
            await die("kept")
            await (eventBus as any).__hooks.onApplicationPrepareShutdown()

            const [{ id }] = await rows()
            await eventBus.retryFailedEvents({ id })

            expect(await rows()).toEqual([
              expect.objectContaining({
                status: "pending",
                last_error: "kept: first",
                subscriber_errors: [
                  expect.objectContaining({ message: "first" }),
                ],
              }),
            ])
          })

          it("discards failed events only", async () => {
            eventBus.subscribe("gone", fails("x"), { subscriberId: "gone" })
            await start(eventBus)
            await die("gone")
            const [{ id }] = await rows()
            await eventBus.emit(message("gone"), { delay: 60_000 })
            const pending = (await rows()).find((row) => row.id !== id)

            expect(await eventBus.discardFailedEvents([])).toEqual([])
            expect(
              await eventBus.discardFailedEvents([id, pending.id])
            ).toEqual([id])
            expect((await rows()).map((row) => row.id)).toEqual([pending.id])
          })

          it("tells what each queued event waits for", async () => {
            // Not started, so nothing is delivered.
            const row = (
              id: string,
              columns: Record<string, unknown>,
              dueInSeconds = 0
            ) =>
              knex.raw(
                `INSERT INTO event_bus_message
                   (id, event_name, status, owner, attempts, max_attempts,
                    ordering_key, ordering_seq, available_at)
                 VALUES (?, ?, ?, ?, ?, 3, ?, ?, now() + ? * interval '1 second')`,
                [
                  id,
                  (columns.name as string) ?? "order.placed",
                  (columns.status as string) ?? "pending",
                  (columns.owner as string) ?? null,
                  (columns.attempts as number) ?? 0,
                  (columns.key as string) ?? null,
                  (columns.seq as number) ?? null,
                  dueInSeconds,
                ]
              )
            await row("held", { status: "grouped" }, 3600)
            await row("held-expired", { status: "grouped" }, -5)
            await row("blocked-2", { status: "queued", key: "k", seq: 3 }, -9)
            await row("blocked-1", { status: "queued", key: "k", seq: 2 }, -9)
            await row("scheduled", { name: "cart.reminder" }, 600)
            await row("retrying", { attempts: 1 }, 30)
            await row("retry-due", { attempts: 1 }, -2)
            await row("lease-expired", { owner: "crashed" }, -20)
            await row("delivering", { owner: "w", key: "k", seq: 1 }, 30)
            await row("dead", { status: "dead" })

            const [events, count] = await eventBus.listAndCountQueuedEvents()

            expect(events.map(({ id, state }) => [id, state])).toEqual([
              ["delivering", "delivering"],
              ["lease-expired", "ready"],
              ["retry-due", "ready"],
              ["retrying", "retrying"],
              ["scheduled", "scheduled"],
              ["blocked-1", "blocked"],
              ["blocked-2", "blocked"],
              ["held", "held"],
            ])
            expect(count).toBe(8)
            expect(events[0].due_at).toBeNull()
            expect(events[3].due_at!.getTime()).toBeGreaterThan(Date.now())

            const summary = await eventBus.retrieveQueueSummary()
            expect(summary).toEqual({
              states: {
                delivering: 1,
                ready: 2,
                retrying: 1,
                scheduled: 1,
                blocked: 2,
                held: 1,
              },
              oldest_ready_ms: expect.any(Number),
              failed: 1,
              failed_event_names: ["order.placed"],
              delivered_retention_minutes: null,
            })
            expect(summary.oldest_ready_ms).toBeGreaterThanOrEqual(20_000)

            const ids = async (
              filters: Parameters<typeof eventBus.listAndCountQueuedEvents>[0]
            ) =>
              (await eventBus.listAndCountQueuedEvents(filters))[0].map(
                ({ id }) => id
              )
            expect(await ids({ state: ["retrying", "held"] })).toEqual([
              "retrying",
              "held",
            ])
            expect(await ids({ ordering_key: "k" })).toEqual([
              "delivering",
              "blocked-1",
              "blocked-2",
            ])
            expect(await ids({ name: "cart.reminder" })).toEqual(["scheduled"])
          })

          it("keeps delivered events with the subscribers that ran, and what failed before", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              deliveredRetentionMinutes: 10,
            })
            bus.subscribe("kept", async () => undefined, { subscriberId: "ok" })
            bus.subscribe(
              "kept",
              jest
                .fn()
                .mockRejectedValueOnce(new Error("down"))
                .mockResolvedValue(undefined),
              { subscriberId: "flaky" }
            )
            await start(bus)

            await bus.emit(message("kept", { n: 1 }), { attempts: 2 })
            await waitFor(async () => (await rows())[0]?.status === "delivered")

            const [[event], count] = await bus.listAndCountDeliveredEvents()
            expect(count).toBe(1)
            expect(event).toEqual({
              id: expect.stringMatching(/^evbus_/),
              name: "kept",
              failed_attempts: 1,
              max_attempts: 2,
              ordering_key: null,
              completed_subscriber_ids: ["ok", "flaky"],
              errors: [
                {
                  subscriber_id: "flaky",
                  message: "down",
                  stack: expect.stringContaining("Error: down"),
                },
              ],
              created_at: expect.any(Date),
              delivered_at: expect.any(Date),
              expires_at: new Date(event.delivered_at.getTime() + 600_000),
            })
            expect(await bus.retrieveDeliveredEvent(event.id)).toEqual(
              expect.objectContaining({ data: { n: 1 } })
            )
            await expect(bus.retrieveFailedEvent(event.id)).rejects.toThrow(
              "was not found"
            )

            // It is neither left to deliver nor failed.
            expect((await bus.listAndCountQueuedEvents())[1]).toBe(0)
            expect(await bus.retrieveQueueSummary()).toEqual(
              expect.objectContaining({
                failed: 0,
                delivered_retention_minutes: 10,
              })
            )
            expect(await bus.retryDeadLetters([event.id])).toEqual([])
            expect(await bus.discardFailedEvents([event.id])).toEqual([])
          })

          it("leaves out delivered events that expired, before they are purged", async () => {
            const bus = createInstance("server", {
              ...moduleOptions,
              deliveredRetentionMinutes: 10,
            })
            await knex.raw(
              `INSERT INTO event_bus_message (id, event_name, status, available_at)
               VALUES ('expired', 'e', 'delivered', now() - interval '11 minutes'),
                      ('kept', 'e', 'delivered', now() - interval '9 minutes')`
            )

            const [events, count] = await bus.listAndCountDeliveredEvents()
            expect(events.map(({ id }) => id)).toEqual(["kept"])
            expect(count).toBe(1)
            await expect(bus.retrieveDeliveredEvent("expired")).rejects.toThrow(
              "was not found"
            )
          })

          it("doesn't show what a retried event died of once it's delivered", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              deliveredRetentionMinutes: 10,
            })
            bus.subscribe(
              "retried",
              jest
                .fn()
                .mockRejectedValueOnce(new Error("down"))
                .mockResolvedValue(undefined),
              { subscriberId: "flaky" }
            )
            await start(bus)
            await bus.emit(message("retried"))
            await waitFor(async () => (await rows())[0]?.status === "dead")

            await bus.retryFailedEvents({})
            await waitFor(async () => (await rows())[0]?.status === "delivered")

            const [[event]] = await bus.listAndCountDeliveredEvents()
            expect(event).toEqual(
              expect.objectContaining({ failed_attempts: 0, errors: [] })
            )
          })

          it("doesn't read delivered events to tell what is queued", async () => {
            await knex.raw(
              `INSERT INTO event_bus_message (id, event_name, status, available_at)
               SELECT 'kept' || i, 'e', 'delivered', now()
               FROM generate_series(1, 5000) i`
            )
            await knex.raw("ANALYZE event_bus_message")

            for (const [sql, params] of [
              [QUEUE_SUMMARY, []],
              [COUNT_QUEUED, [null, null, null]],
              [LIST_QUEUED, [null, null, null, 20, 0]],
            ] as [string, unknown[]][]) {
              const { rows: plan } = await fromKnex(knex).query(
                `EXPLAIN ${sql}`,
                params
              )
              expect(JSON.stringify(plan)).not.toContain("Seq Scan")
            }
          })

          it("filters delivered events by name, subscriber and time, and pages them", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              concurrency: 1,
              deliveredRetentionMinutes: 10,
            })
            bus.subscribe("a", async () => undefined, { subscriberId: "first" })
            bus.subscribe("b", async () => undefined, {
              subscriberId: "second",
            })
            await start(bus)
            await bus.emit([message("a"), message("a"), message("b")])
            await waitFor(async () =>
              (await rows()).every(({ status }) => status === "delivered")
            )
            const names = async (
              ...args: Parameters<typeof bus.listAndCountDeliveredEvents>
            ) => {
              const [events, count] = await bus.listAndCountDeliveredEvents(
                ...args
              )
              return [events.map(({ name }) => name), count]
            }

            expect(await names({ name: "a" })).toEqual([["a", "a"], 2])
            expect(await names({ subscriber_id: ["second"] })).toEqual([
              ["b"],
              1,
            ])
            expect(await names({}, { take: 1, order: "DESC" })).toEqual([
              ["b"],
              3,
            ])
            expect(
              await names({
                delivered_at: {
                  $gt: new Date(Date.now() + 1000).toISOString(),
                },
              })
            ).toEqual([[], 0])
          })

          it("deletes a delivered event emitted with deleteOnDelivery, also in a group, and keeps it if it fails", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              deliveredRetentionMinutes: 10,
            })
            const ran = jest.fn().mockResolvedValue(undefined)
            bus.subscribe("secret", ran, { subscriberId: "secret" })
            bus.subscribe("secret-fails", fails("down"), {
              subscriberId: "secret-fails",
            })
            await start(bus)

            const grouped = message("secret")
            grouped.metadata = { ...grouped.metadata, eventGroupId: "group" }
            await bus.emit([message("secret"), grouped], {
              deleteOnDelivery: true,
            })
            await bus.releaseGroupedEvents("group")
            await bus.emit(message("secret-fails"), { deleteOnDelivery: true })

            await waitFor(() => ran.mock.calls.length === 2)
            await waitFor(async () => {
              const left = await rows()
              return left.length === 1 && left[0].status === "dead"
            })
          })

          it("keeps the delivered events of an ordering key without holding back the key or its dedup id", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              deliveredRetentionMinutes: 10,
            })
            const order: number[] = []
            bus.subscribe(
              "keyed",
              async ({ data }) => void order.push((data as { n: number }).n),
              { subscriberId: "keyed" }
            )
            await start(bus)

            const allDelivered = async (count: number) => {
              const all = await rows()
              return (
                all.length === count &&
                all.every(({ status }) => status === "delivered")
              )
            }
            await bus.emit(
              [1, 2, 3].map((n) => message("keyed", { n })),
              { orderingKey: "key" }
            )
            await waitFor(() => allDelivered(3))
            await bus.emit(message("keyed", { n: 4 }), { jobId: "job" })
            await waitFor(() => allDelivered(4))
            await bus.emit(message("keyed", { n: 5 }), { jobId: "job" })
            await waitFor(() => allDelivered(5))

            expect(order).toEqual([1, 2, 3, 4, 5])
          })

          it.each([
            [10, 1],
            [undefined, 0],
          ])(
            "purges delivered events past a deliveredRetentionMinutes of %s minutes, and leaves dead letters",
            async (deliveredRetentionMinutes, left) => {
              const bus = createInstance("worker", {
                ...moduleOptions,
                deliveredRetentionMinutes,
              })
              bus.subscribe("old", jest.fn())
              await bus.emit([message("old"), message("old"), message("old")])
              const [old, , failed] = await rows()
              await knex.raw(
                `UPDATE event_bus_message
                 SET status = CASE WHEN id = :failed THEN 'dead' ELSE 'delivered' END,
                     available_at = now() - CASE WHEN id = :old
                       THEN interval '11 minutes' ELSE interval '9 minutes' END`,
                { old: old.id, failed: failed.id }
              )

              await start(bus)

              await waitFor(async () => (await rows()).length === left + 1)
              const statuses = (await rows()).map(({ status }) => status)
              expect(
                statuses.filter((status) => status === "dead")
              ).toHaveLength(1)
              expect((await rows()).map(({ id }) => id)).not.toContain(old.id)
            }
          )

          it("reports an empty queue", async () => {
            expect(await eventBus.retrieveQueueSummary()).toEqual({
              states: {
                delivering: 0,
                ready: 0,
                retrying: 0,
                scheduled: 0,
                blocked: 0,
                held: 0,
              },
              oldest_ready_ms: null,
              failed: 0,
              failed_event_names: [],
              delivered_retention_minutes: null,
            })
          })
        })

        sameDatabaseOnly("metrics", () => {
          const measured = "measured"
          const deep = "deep"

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
            // Durations are per event only, whatever the subscriber ids, in
            // the provider's few buckets.
            expect(
              (await metricPoints("event_bus.delivery.duration"))
                .filter(
                  ({ attributes }) =>
                    (attributes as any).event_name === measured
                )
                .map(({ attributes, value }) => ({
                  attributes,
                  boundaries: (value as any).buckets.boundaries,
                  count: (value as any).count,
                }))
            ).toEqual([
              {
                attributes: { event_name: measured },
                boundaries: [100, 1000, 10000],
                count: 2,
              },
            ])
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

        sameDatabaseOnly("emit", () => {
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

        sameDatabaseOnly("emit options", () => {
          it("stores a delayed event as due after its delay, and doesn't claim it before", async () => {
            eventBus.subscribe("delayed", jest.fn())

            await eventBus.emit(message("delayed"), { delay: 600_000 })

            expect(await dueAfterMs()).toEqual([600_000])
            expect(await claimDue()).toEqual([])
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

          it("leaves a dead letter dead when its dedup id becomes pending while the retry runs", async () => {
            eventBus.subscribe("dedup-race", jest.fn())
            await eventBus.emit(message("dedup-race"), { jobId: "r" })
            await knex.raw(`UPDATE event_bus_message SET status = 'dead'`)
            const [dead] = await rows()

            let commit!: () => void
            const committed = new Promise<void>((resolve) => (commit = resolve))
            let inserted!: () => void
            const rowInserted = new Promise<void>(
              (resolve) => (inserted = resolve)
            )
            const concurrentEmit = knex.transaction(async (trx) => {
              await trx.raw(
                `INSERT INTO event_bus_message (id, event_name, dedup_id, available_at)
                 VALUES ('evbus_race', 'dedup-race', 'job:r', now())`
              )
              inserted()
              await committed
            })
            await rowInserted

            // The retry doesn't see the uncommitted row, so it waits on the
            // dedup index until that row commits.
            const retry = eventBus.retryDeadLetters([dead.id])
            await waitFor(
              async () =>
                (
                  await knex.raw(
                    `SELECT 1 FROM pg_stat_activity
                     WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE event_bus_message%'`
                  )
                ).rows.length > 0
            )
            commit()
            await concurrentEmit

            await expect(retry).resolves.toEqual([])
            expect(
              (await rows()).find((row) => row.id === dead.id).status
            ).toBe("dead")
          })

          it("keeps one row when two emits with the same job id run at once", async () => {
            const other = createInstance("server")
            for (const bus of [eventBus, other]) {
              bus.subscribe("same-job", jest.fn())
            }

            await Promise.all([
              eventBus.emit(message("same-job", { n: 1 }), { jobId: "j" }),
              other.emit(message("same-job", { n: 2 }), { jobId: "j" }),
            ])

            expect((await rows()).map((row) => row.dedup_id)).toEqual(["job:j"])
          })

          it("uses the module's jobOptions delay and priority as defaults", async () => {
            const bus = createInstance("server", {
              ...moduleOptions,
              jobOptions: { delay: 600_000, priority: 7 },
            })
            bus.subscribe("*", jest.fn())

            await bus.emit(message("module-defaults"))
            await bus.emit(message("emit-options"), { delay: 0, priority: 3 })

            expect((await rows()).map((row) => row.priority)).toEqual([7, 3])
            expect(await dueAfterMs()).toEqual([600_000, 0])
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

        sameDatabaseOnly("grouped events", () => {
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
            eventBus.subscribe("in-process-only", jest.fn(), {
              inProcess: true,
            })

            await eventBus.emit([
              grouped("grouped", "group-1", { id: "1" }),
              grouped("grouped", "group-1", { id: "2" }),
              grouped("grouped", "group-2", { id: "3" }),
              grouped("in-process-only", "group-1"),
              // Nothing would see it, so it isn't stored.
              grouped("unseen", "group-1"),
            ])

            expect((await rows()).map((row) => row.status)).toEqual([
              "grouped",
              "grouped",
              "grouped",
              "grouped",
            ])
            expect(await claimDue()).toEqual([])

            await start(eventBus)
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
            // The event without a queued subscriber is dropped at release.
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

          it("runs in-process subscribers once when a group is released twice at the same time", async () => {
            const inProcess = jest.fn()
            const other = createInstance("server")
            for (const bus of [eventBus, other]) {
              bus.subscribe("twice", jest.fn())
              bus.subscribe("twice", inProcess, { inProcess: true })
            }
            await eventBus.emit([
              grouped("twice", "group-1"),
              grouped("twice", "group-1"),
            ])

            await Promise.all([
              eventBus.releaseGroupedEvents("group-1"),
              other.releaseGroupedEvents("group-1"),
            ])

            // Both releases have started their in-process subscribers by now.
            await waitFor(() => inProcess.mock.calls.length > 0)
            expect(inProcess).toHaveBeenCalledTimes(2)
            expect((await rows()).map((row) => row.status)).toEqual([
              "pending",
              "pending",
            ])
          })

          it("applies a grouped event's delay from its release", async () => {
            eventBus.subscribe("delayed", jest.fn())
            await eventBus.emit(grouped("delayed", "group-1"), {
              delay: 600_000,
            })

            await eventBus.releaseGroupedEvents("group-1")

            expect(await dueAfterMs()).toEqual([600_000])
            expect(await claimDue()).toEqual([])
          })

          it("keeps a grouped event's priority through its release", async () => {
            eventBus.subscribe("*", jest.fn())
            await eventBus.emit(grouped("internal", "group-1"), {
              internal: true,
            })
            await eventBus.emit(grouped("default", "group-1"))
            await eventBus.emit(grouped("critical", "group-1"), {
              priority: 10,
            })

            await eventBus.releaseGroupedEvents("group-1")

            expect(
              (await rows()).map((row) => [row.event_name, row.priority])
            ).toEqual([
              ["internal", EventPriority.LOWEST],
              ["default", EventPriority.DEFAULT],
              ["critical", 10],
            ])
          })

          it("doesn't release a group that expired", async () => {
            const inProcess = jest.fn()
            eventBus.subscribe("expired", jest.fn())
            eventBus.subscribe("expired", inProcess, { inProcess: true })
            await eventBus.emit(grouped("expired", "group-1"))
            await knex.raw(
              `UPDATE event_bus_message SET available_at = now() - interval '1 second'`
            )

            await eventBus.releaseGroupedEvents("group-1")

            expect((await rows()).map((row) => row.status)).toEqual(["grouped"])
            expect(inProcess).not.toHaveBeenCalled()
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

          it("delivers an event emitted on a server instance from a worker", async () => {
            const server = createInstance("server")
            const subscriber = jest.fn().mockResolvedValue(undefined)
            server.subscribe("server-event", subscriber)
            await start(server)

            await server.emit(message("server-event"))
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

        sameDatabaseOnly("retries", () => {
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
          })
        })

        sameDatabaseOnly("dead letters", () => {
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

          it("lists dead letters newest first, a page at a time", async () => {
            eventBus.subscribe("*", jest.fn())
            await eventBus.emit([
              message("listed", { n: 1 }),
              message("listed", { n: 2 }),
              message("listed", { n: 3 }),
              message("other", { n: 4 }),
            ])
            await knex.raw(
              `UPDATE event_bus_message SET status = 'dead',
               available_at = now() - ((data->>'n')::int * interval '1 hour')`
            )
            const page = async (options: object) =>
              (await eventBus.listDeadLetters(options)).map(
                ({ data }) => (data as { n: number }).n
              )

            expect(await page({})).toEqual([1, 2, 3, 4])
            expect(await page({ eventName: "listed" })).toEqual([1, 2, 3])
            expect(
              await page({ eventName: "listed", limit: 2, offset: 1 })
            ).toEqual([2, 3])
          })

          it("purges dead letters past the configured retention", async () => {
            const bus = createInstance("worker", {
              ...moduleOptions,
              deadLetterRetentionDays: 7,
            })
            bus.subscribe("old", jest.fn())
            await bus.emit([message("old"), message("old")])
            const [old, recent] = await rows()
            await knex.raw(
              `UPDATE event_bus_message SET status = 'dead',
               available_at = now() - CASE WHEN id = ? THEN interval '8 days' ELSE interval '6 days' END`,
              [old.id]
            )

            await start(bus)

            await waitFor(async () => (await rows()).length === 1)
            expect((await rows())[0].id).toBe(recent.id)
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

        sameDatabaseOnly("several dispatchers", () => {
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
            // Stopped, the dispatchers can't deliver anything more.
            for (const bus of buses) {
              await (bus as any).__hooks.onApplicationShutdown()
            }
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

            const claimed = await fromKnex(knex).query(CLAIM_MESSAGES, [
              "evbus_second",
              30_000,
              10,
            ])
            expect(claimed.rows).toEqual([])
            const [row] = await rows()
            expect(row.owner).toEqual(expect.stringMatching(/^evbus_/))
            expect(row.deliveries).toBe(1)

            release()
            await waitFor(async () => (await rows()).length === 0)
          })

          it("ignores the writes of a dispatcher that lost its lease", async () => {
            const client = fromKnex(knex)
            eventBus.subscribe("lost", jest.fn())
            await eventBus.emit(message("lost"))
            const {
              rows: [claimed],
            } = await client.query<{ id: string }>(CLAIM_MESSAGES, [
              "evbus_a",
              30_000,
              10,
            ])
            // Its lease expired and another dispatcher claimed the row.
            await knex.raw(`UPDATE event_bus_message SET owner = 'evbus_b'`)
            const [before] = await rows()

            const writes = await Promise.all([
              client.query(DELETE_DELIVERED, [claimed.id, "evbus_a"]),
              client.query(RECORD_FAILURE, [
                claimed.id,
                "evbus_a",
                "[]",
                true,
                0,
                "boom",
                "[]",
              ]),
              client.query(MARK_DEAD, [claimed.id, "evbus_a", "dead"]),
            ])

            expect(writes.map(({ rowCount }) => rowCount)).toEqual([0, 0, 0])
            expect(await rows()).toEqual([before])
          })
        })

        sameDatabaseOnly("crashes", () => {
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
            const deliveredAfterLease: boolean[] = []
            let leaseEnd: string
            // Compared on the database's clock, which sets the lease.
            eventBus.subscribe("crashed", async () => {
              const { rows } = await knex.raw(
                `SELECT now() >= ?::timestamptz AS after`,
                [leaseEnd]
              )
              deliveredAfterLease.push(rows[0].after)
            })
            await eventBus.emit(message("crashed"))
            await leaveClaimed(1, 500)
            leaseEnd = (
              await knex.raw(
                `SELECT available_at::text AS at FROM event_bus_message`
              )
            ).rows[0].at

            await start(eventBus)

            await waitFor(() => deliveredAfterLease.length === 1)
            expect(deliveredAfterLease).toEqual([true])
            await waitFor(async () => (await rows()).length === 0)
          })

          it("delivers at once a row handed back at shutdown, without counting the claim", async () => {
            const subscriber = jest.fn().mockResolvedValue(undefined)
            eventBus.subscribe("handed-back", subscriber)
            await eventBus.emit(message("handed-back"))
            await leaveClaimed(1, 60_000)

            await fromKnex(knex).query(RELEASE_HELD, ["evbus_crashed"])
            const [row] = (
              await knex.raw(
                `SELECT owner, deliveries, available_at <= now() AS due
                 FROM event_bus_message`
              )
            ).rows
            expect(row).toEqual({ owner: null, deliveries: 0, due: true })

            await start(eventBus)
            await waitFor(() => subscriber.mock.calls.length === 1)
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
                `SELECT status, ordering_seq, data, attempts, available_at,
                      delay_ms
               FROM event_bus_message
               WHERE ordering_key = ? ORDER BY ordering_seq`,
                [key]
              )
            ).rows

          const heldLocks = new Set<() => Promise<void>>()

          // A test that failed while holding locks would hang the shutdown.
          afterEach(async () => {
            for (const release of heldLocks) {
              await release()
            }
          })

          /**
           * Takes the keys' locks, as another transaction would. Returns what
           * releases them.
           */
          const holdLocks = async (keys: string[]) => {
            let release!: () => void
            const released = new Promise<void>((resolve) => (release = resolve))
            let holding!: Promise<unknown>
            await new Promise<void>((locked, failed) => {
              holding = knex
                .transaction(async (trx) => {
                  await fromKnex(trx).query(LOCK_ORDERING_KEYS, [keys, "0"])
                  locked()
                  await released
                })
                .catch(failed)
            })
            const releaseLocks = async () => {
              heldLocks.delete(releaseLocks)
              release()
              await holding
            }
            heldLocks.add(releaseLocks)
            return releaseLocks
          }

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
              ["queued", 2, 2],
              ["queued", 3, 3],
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
              backoff: 60_000,
            })
            await eventBus.emit(keyed("retrying", "k", { n: "second" }))
            await eventBus.emit(message("unkeyed", { n: "unkeyed" }))

            await waitFor(() => delivered.includes("unkeyed"))
            // Once the first event's failure is recorded, it stays its key's
            // head and holds back the next one.
            await waitFor(async () => (await queueOf("k"))[0]?.attempts === 1)
            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([
              ["pending", "first"],
              ["queued", "second"],
            ])
            expect(delivered).toEqual(["unkeyed"])

            await knex.raw(
              `UPDATE event_bus_message SET available_at = now()
               WHERE ordering_key = 'k' AND status = 'pending'`
            )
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
              delay: 60_000,
            })
            await eventBus.emit(keyed("delayed", "k", { n: "next" }))
            await eventBus.emit(keyed("delayed", "other", { n: "other key" }))

            await waitFor(() => delivered.includes("other key"))
            // The delayed head isn't due yet, so its key's next event waits.
            const queue = await queueOf("k")
            expect(queue.map((row) => [row.status, row.data.n])).toEqual([
              ["pending", "delayed"],
              ["queued", "next"],
            ])
            expect(new Date(queue[0].available_at).getTime()).toBeGreaterThan(
              Date.now()
            )
            expect(delivered).toEqual(["other key"])

            await knex.raw(
              `UPDATE event_bus_message SET available_at = now()
               WHERE ordering_key = 'k' AND status = 'pending'`
            )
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
              ["queued", "poison"],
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

          it("drops an event whose dedup id a queued event holds", async () => {
            eventBus.subscribe("*", jest.fn())

            await eventBus.emit(keyed("dedup", "k", { n: 1 }))
            await eventBus.emit(keyed("dedup", "k", { n: 2 }), { jobId: "x" })
            await eventBus.emit(keyed("dedup", "k", { n: 3 }), { jobId: "x" })
            await eventBus.emit(message("dedup", { n: 4 }), { jobId: "x" })

            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([
              ["pending", 1],
              ["queued", 2],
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
              ["queued", "grouped 1"],
              ["queued", "grouped 2"],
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

          it("releases a keyed group once when two releases race, with one head per key", async () => {
            const releasers = Array.from({ length: 2 }, () =>
              createInstance("server")
            )
            const interceptor = jest.fn()
            releasers.forEach((bus) => {
              bus.subscribe("*", jest.fn())
              bus.addInterceptor(interceptor)
            })
            await releasers[0].emit(
              [1, 2, 3].flatMap((n) => [
                {
                  ...keyed("raced", "k1", { n }),
                  metadata: { eventGroupId: "raced" },
                },
                {
                  ...keyed("raced", "k2", { n }),
                  metadata: { eventGroupId: "raced" },
                },
                {
                  ...message("raced", { n }),
                  metadata: { eventGroupId: "raced" },
                },
              ])
            )

            await Promise.all(
              releasers.map((bus) => bus.releaseGroupedEvents("raced"))
            )

            for (const key of ["k1", "k2"]) {
              expect(
                (await queueOf(key)).map((row) => [
                  row.status,
                  row.ordering_seq,
                  row.data.n,
                ])
              ).toEqual([
                ["pending", 1, 1],
                ["queued", 2, 2],
                ["queued", 3, 3],
              ])
            }
            expect(
              (await rows()).filter((row) => row.ordering_key === null)
            ).toHaveLength(3)
            // Each row was taken by one release only.
            expect(interceptor).toHaveBeenCalledTimes(9)
          })

          it("keeps a keyed grouped event's delay, counted from its release, in its place in the key", async () => {
            eventBus.subscribe("*", jest.fn())
            await eventBus.emit(keyed("delayed group", "k", { n: "head" }))
            await eventBus.emit(
              {
                ...keyed("delayed group", "k", { n: "grouped" }),
                metadata: { eventGroupId: "delayed" },
              },
              { delay: 60_000 }
            )

            const releasedAt = Date.now()
            await eventBus.releaseGroupedEvents("delayed")

            const queue = await queueOf("k")
            expect(queue.map((row) => [row.status, row.data.n])).toEqual([
              ["pending", "head"],
              ["queued", "grouped"],
            ])
            const dueIn = new Date(queue[1].available_at).getTime() - releasedAt
            expect(dueIn).toBeGreaterThan(55_000)
            expect(dueIn).toBeLessThanOrEqual(61_000)
          })

          it("emits, releases and retries more keys than one transaction locks, with one head per key", async () => {
            eventBus.subscribe("*", jest.fn())
            const KEYS = 1200
            const keys = Array.from({ length: KEYS }, (_, k) => `key_${k}`)
            const perKey = async () =>
              (
                await knex.raw(
                  `SELECT ordering_key,
                          count(*) FILTER (WHERE status = 'pending')::int AS heads,
                          array_agg(data->>'n' ORDER BY ordering_seq) AS order
                   FROM event_bus_message GROUP BY ordering_key`
                )
              ).rows

            await eventBus.emit(
              [0, 1].flatMap((n) =>
                keys.map((key) => keyed("many", key, { n: String(n) }))
              )
            )
            await eventBus.emit(
              keys.map((key) => ({
                ...keyed("many", key, { n: "2" }),
                metadata: { eventGroupId: "big" },
              }))
            )
            await eventBus.releaseGroupedEvents("big")

            let rowsPerKey = await perKey()
            expect(rowsPerKey).toHaveLength(KEYS)
            for (const key of rowsPerKey) {
              expect(key).toEqual(
                expect.objectContaining({ heads: 1, order: ["0", "1", "2"] })
              )
            }

            const { rows: all } = await knex.raw(
              `UPDATE event_bus_message SET status = 'dead' RETURNING id`
            )
            const retried = await eventBus.retryDeadLetters(
              all.map(({ id }) => id)
            )
            expect(retried).toHaveLength(KEYS * 3)
            rowsPerKey = await perKey()
            expect(rowsPerKey).toHaveLength(KEYS)
            for (const key of rowsPerKey) {
              expect(key.heads).toBe(1)
            }
          })

          it("fails an emit that waits longer than orderingLockTimeoutMs for its key's lock", async () => {
            const bus = createInstance("server", {
              ...moduleOptions,
              orderingLockTimeoutMs: 200,
            })
            bus.subscribe("*", jest.fn())
            const release = await holdLocks(["hot"])

            await expect(
              bus.emit(keyed("locked", "hot", { n: 1 }))
            ).rejects.toThrow(
              "timed out waiting for the lock of 1 ordering key(s) (hot)"
            )
            expect(await queueOf("hot")).toEqual([])

            await release()
            await bus.emit(keyed("locked", "hot", { n: 2 }))
            expect((await queueOf("hot")).map((row) => row.data.n)).toEqual([2])
          })

          it("doesn't start a key's next event before a timed-out subscriber of its head returns", async () => {
            const events: string[] = []
            let finish!: () => void
            eventBus.subscribe(
              "*",
              async (event) => {
                const { n } = event.data as { n: string }
                events.push(`start ${n}`)
                if (n === "first") {
                  await new Promise<void>((resolve) => (finish = resolve))
                }
                events.push(`end ${n}`)
              },
              { subscriberId: "sub" }
            )
            await start(eventBus)

            await eventBus.emit([
              keyed("timeout", "k", { n: "first" }),
              keyed("timeout", "k", { n: "second" }),
            ])
            await waitFor(() => events.includes("start first"))
            // Well past the 500ms timeout: the head is still held.
            await sleep(1500)
            expect(events).toEqual(["start first"])
            const [head] = await queueOf("k")
            expect(head).toEqual(
              expect.objectContaining({ status: "pending", attempts: 0 })
            )

            finish()
            await waitFor(() => events.includes("end second"))
            expect(events).toEqual([
              "start first",
              "end first",
              "start second",
              "end second",
            ])
            // It succeeded, only late.
            await waitFor(async () => (await rows()).length === 0)
          })

          // Sits through the shutdown grace, so it runs once.
          sameDatabaseOnly("with a subscriber that never returns", () => {
            it("records the attempt of a subscriber that never returns at shutdown, so its key continues", async () => {
              const delivered: string[] = []
              const subscribe = (bus: PostgresEventBusService) =>
                bus.subscribe(
                  "*",
                  async (event) => {
                    const { n } = event.data as { n: string }
                    if (n === "hangs") {
                      await new Promise(() => {})
                    }
                    delivered.push(n)
                  },
                  { subscriberId: "sub" }
                )
              const first = createInstance("worker")
              subscribe(first)
              await first.emit([
                keyed("hung", "k", { n: "hangs" }),
                keyed("hung", "k", { n: "next" }),
              ])
              await start(first)
              await sleep(1000)
              expect(delivered).toEqual([])
              await (first as any).__hooks.onApplicationPrepareShutdown()

              const second = createInstance("worker")
              subscribe(second)
              await start(second)
              await waitFor(() => delivered.includes("next"))
              const [deadLetter] = await second.listDeadLetters()
              expect(deadLetter).toEqual(
                expect.objectContaining({
                  data: { n: "hangs" },
                  attempts: 1,
                  last_error: "sub: Subscriber timed out after 500ms",
                })
              )
            })
          })

          it("keeps delivering other events while the locks of finished heads are taken", async () => {
            const delivered: string[] = []
            eventBus.subscribe("*", async (event) => {
              delivered.push((event.data as { n: string }).n)
            })
            const keys = ["k1", "k2", "k3", "k4"]
            await eventBus.emit(
              keys.map((key) => keyed("held", key, { n: key }))
            )
            const release = await holdLocks(keys)
            await start(eventBus)
            await waitFor(() => delivered.length === keys.length)

            await knex.raw(
              `INSERT INTO event_bus_message (id, event_name, data, available_at)
               SELECT 'evbus_plain_' || i, 'plain', '{"n":"plain"}', now()
               FROM generate_series(1, 10) i`
            )
            await waitFor(
              () => delivered.filter((n) => n === "plain").length === 10
            )
            await waitFor(async () => (await rows()).length === keys.length)

            await release()
            await waitFor(async () => (await rows()).length === 0)
            // The heads were finished late, not delivered again.
            expect(delivered).toHaveLength(keys.length + 10)
          })

          it("limits the wait for all the locks of an emit, not for each, and leaves the statement timeout as it was", async () => {
            const bus = createInstance("server", {
              ...moduleOptions,
              orderingLockTimeoutMs: 600,
            })
            bus.subscribe("*", jest.fn())
            const keys = ["k1", "k2", "k3", "k4"]
            const { rows: inLockOrder } = await knex.raw(
              `SELECT k FROM unnest(?::text[]) k ORDER BY hashtext(k)`,
              [keys]
            )
            const releases: (() => Promise<void>)[] = []
            for (const { k } of inLockOrder) {
              releases.push(await holdLocks([k]))
            }

            const emitted = expect(
              bus.emit(keys.map((key) => keyed("limit", key)))
            ).rejects.toThrow("timed out waiting for the lock")
            // No single lock is waited for longer than the limit.
            for (const release of releases) {
              await sleep(400)
              await release()
            }
            await emitted
            expect(await rows()).toEqual([])

            const timeouts: string[] = []
            await knex.transaction(async (trx) => {
              await trx.raw(`SET LOCAL statement_timeout = '7s'`)
              await withOrderingKeys(
                (run) => run(fromKnex(trx)),
                keys,
                600,
                async (client) => {
                  const result = await client.query<{ timeout: string }>(
                    `SELECT current_setting('statement_timeout') AS timeout`
                  )
                  timeouts.push(result.rows[0].timeout)
                }
              )
            })
            expect(timeouts).toEqual(["7s"])
          })

          it("lets a key continue once its head's lease expired 3 times", async () => {
            const delivered: string[] = []
            eventBus.subscribe("*", async (event) => {
              delivered.push((event.data as { n: string }).n)
            })
            await eventBus.emit([
              keyed("crashed", "k", { n: "poison" }),
              keyed("crashed", "k", { n: "after" }),
            ])
            await knex.raw(
              `UPDATE event_bus_message
               SET owner = 'evbus_crashed', deliveries = 3, available_at = now()
               WHERE status = 'pending'`
            )

            await start(eventBus)

            await waitFor(() => delivered.length === 1)
            expect(delivered).toEqual(["after"])
            const [deadLetter] = await eventBus.listDeadLetters()
            expect(deadLetter).toEqual(
              expect.objectContaining({ data: { n: "poison" }, attempts: 0 })
            )
          })

          it("leaves dead a keyed row that became dead after the retry read its keys", async () => {
            let onKeysRead = async () => {}
            const hooked = {
              client: knex.client,
              transaction: (run, config) => knex.transaction(run, config),
              raw: async (sql: string, bindings: unknown[]) => {
                const result = await knex.raw(sql, bindings as any)
                if (sql.includes("SELECT DISTINCT ordering_key AS key")) {
                  await onKeysRead()
                }
                return result
              },
            }
            const bus = new PostgresEventBusService(
              { logger, eventBusPostgresConnection: hooked as any },
              moduleOptions,
              { worker_mode: "server" } as any
            )
            instances.push(bus)
            bus.subscribe("*", jest.fn())
            await bus.emit(keyed("race", "k", { n: "head" }))
            const [{ id }] = (
              await knex.raw(`SELECT id FROM event_bus_message`)
            ).rows
            // Its last attempt fails while the retry runs.
            onKeysRead = async () => {
              await knex.raw(
                `UPDATE event_bus_message SET status = 'dead' WHERE id = ?`,
                [id]
              )
            }

            expect(await bus.retryDeadLetters([id])).toEqual([])
            expect(
              (await queueOf("k")).map((row) => [row.status, row.data.n])
            ).toEqual([["dead", "head"]])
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
