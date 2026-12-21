import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  isFileDisabled,
  Modules,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import path from "path"
import { setTimeout as sleep } from "timers/promises"

jest.setTimeout(60_000)

/**
 * The cutover from the Redis event bus to the Postgres one, against a real
 * Redis and Postgres: the migration script moves the jobs still queued in
 * BullMQ, loses none, and duplicates none when it runs again.
 */

const workerId = process.env.JEST_WORKER_ID ?? "1"
// A Redis database of its own: the script reads the provider's default queue.
const redisUrl = `${process.env.REDIS_URL ?? "redis://localhost:6379"}/${
  10 + Number(workerId)
}`
const dbName = `medusa-event-bus-cutover-${workerId}`
const QUEUE = "RedisEventBusService:events-queue"

const logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  log: () => {},
} as any

const serviceOf = (mod: any) => (mod.default ?? mod).service
const redisModule = require("@medusajs/medusa/event-bus-redis")
const RedisEventBusService = serviceOf(redisModule)
const [redisLoader] = (redisModule.default ?? redisModule).loaders
const postgresModule = require("@medusajs/medusa/event-bus-postgres")
const PostgresEventBusService = serviceOf(postgresModule)
// Not exported: loaded from the built package, as `db:migrate` loads it.
const scriptPath = require.resolve(
  path.join(
    path.dirname(require.resolve("@medusajs/medusa")),
    "migration-scripts/move-redis-event-bus-jobs"
  )
)
const script = require(scriptPath)

async function loadRedis(options: Record<string, unknown> = {}) {
  const registered: Record<string, any> = {}
  await redisLoader({
    container: {
      register: (resolvers: Record<string, { resolve: () => unknown }>) => {
        for (const [key, resolver] of Object.entries(resolvers)) {
          registered[key] = resolver.resolve()
        }
      },
    },
    logger,
    options: { redisUrl, ...options },
  })
  return registered
}

const hooks = (bus: any) => bus.__hooks ?? {}

describe("Moving the Redis event bus's queue to the Postgres event bus", () => {
  let knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>
  let redis: any
  const buses: any[] = []

  const rows = async () =>
    (
      await knex.raw(
        `SELECT * FROM event_bus_message ORDER BY (data->>'n')::int`
      )
    ).rows

  const queuedJobs = async () =>
    (await redis.llen(`${QUEUE}:wait`)) +
    (await redis.zcard(`${QUEUE}:prioritized`)) +
    (await redis.zcard(`${QUEUE}:delayed`))

  const postgresBus = (workerMode: "server" | "worker" = "server") => {
    const bus = new PostgresEventBusService(
      { logger, eventBusPostgresConnection: knex },
      { pollIntervalMs: 50, subscriberTimeoutMs: 500 },
      { worker_mode: workerMode }
    )
    buses.push(bus)
    return bus
  }

  const containerWith = (eventBus: unknown) =>
    ({
      resolve: (key: string) => {
        if (key === Modules.EVENT_BUS) {
          return eventBus
        }
        if (key === "logger") {
          return logger
        }
        if (key === "configModule") {
          return { projectConfig: { redisUrl } }
        }
        throw new Error(`Unexpected resolve of ${key}`)
      },
    }) as any

  beforeAll(async () => {
    const admin = ModulesSdkUtils.createPgConnection({
      clientUrl: TestDatabaseUtils.getDatabaseURL("postgres"),
      schema: "public",
    })
    try {
      await admin.raw(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
      await admin.raw(`CREATE DATABASE "${dbName}"`)
    } finally {
      await admin.destroy()
    }
    const database = { clientUrl: TestDatabaseUtils.getDatabaseURL(dbName) }
    await ModulesSdkUtils.buildMigrationScript({
      moduleName: Modules.EVENT_BUS,
      pathToMigrations: path.join(
        path.dirname(postgresModule.discoveryPath),
        "migrations"
      ),
    })({ options: { database }, logger } as any)
    knex = ModulesSdkUtils.createPgConnection({ ...database, schema: "public" })
    redis = (await loadRedis()).eventBusRedisConnection
  })

  beforeEach(async () => {
    await redis.flushdb()
    await knex.raw(`TRUNCATE event_bus_message`)
  })

  afterEach(async () => {
    for (const bus of buses.splice(0)) {
      await hooks(bus).onApplicationPrepareShutdown?.()
      await hooks(bus).onApplicationShutdown?.()
    }
  })

  afterAll(async () => {
    await redis.flushdb()
    redis.disconnect()
    await knex.destroy()
  })

  /**
   * Queues in BullMQ, through the Redis provider: a waiting, a prioritized, a
   * delayed and a deduplicated event, and one that failed a first attempt and
   * waits for its retry with one of its two subscribers done.
   */
  async function fillQueue() {
    const retrying = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "shared" }
    )
    retrying.subscribe("cutover.retry", async () => {}, {
      subscriberId: "sub-a",
    })
    retrying.subscribe(
      "cutover.retry",
      async () => {
        throw new Error("fails")
      },
      { subscriberId: "sub-b" }
    )
    await hooks(retrying).onApplicationStart()
    await retrying.emit(
      { name: "cutover.retry", data: { n: 5 } },
      { attempts: 3, backoff: { type: "fixed", delay: 60_000 } }
    )
    while ((await redis.zcard(`${QUEUE}:delayed`)) === 0) {
      await sleep(20)
    }
    await hooks(retrying).onApplicationPrepareShutdown?.()
    await hooks(retrying).onApplicationShutdown?.()

    const server = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "server" }
    )
    buses.push(server)
    server.subscribe("cutover.event", async () => {})
    await server.emit([
      { name: "cutover.event", data: { n: 1 } },
      { name: "cutover.event", data: { n: 2 }, options: { priority: 5 } },
      { name: "cutover.event", data: { n: 3 }, options: { delay: 60_000 } },
      { name: "cutover.event", data: { n: 4 }, options: { jobId: "order:1" } },
    ])
    expect(await queuedJobs()).toBe(5)
  }

  it("is skipped, and not recorded, until the Postgres event bus is loaded", async () => {
    const redisBus = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "server" }
    )
    buses.push(redisBus)
    // The check the migration runner's import of the script makes. The
    // module registry is mocked: it holds the module's loaded service, as here.
    const skippedWith = async (eventBus: unknown) => {
      const spy = jest
        .spyOn(MedusaModule, "getModuleInstance")
        .mockReturnValue({ [Modules.EVENT_BUS]: eventBus })
      try {
        return isFileDisabled(scriptPath)
      } finally {
        spy.mockRestore()
      }
    }

    expect(await skippedWith(undefined)).toBe(true)
    expect(await skippedWith(redisBus)).toBe(true)
    // A lazily loaded module's stand-in, which has a function for any name.
    expect(
      await skippedWith(new Proxy({}, { get: () => async () => {} }))
    ).toBe(true)
    expect(await skippedWith(postgresBus())).toBe(false)
  })

  it("moves every queued job with its progress, and removes it from BullMQ", async () => {
    await fillQueue()
    const startedAt = Date.now()

    await script.default({ container: containerWith(postgresBus()) })

    expect(await queuedJobs()).toBe(0)
    const moved = await rows()
    expect(moved).toEqual([
      expect.objectContaining({
        event_name: "cutover.event",
        status: "pending",
        priority: 100,
        attempts: 0,
        max_attempts: 1,
      }),
      expect.objectContaining({ data: { n: 2 }, priority: 5 }),
      expect.objectContaining({ data: { n: 3 } }),
      // The Redis provider stored the id as "order|1".
      expect.objectContaining({ data: { n: 4 }, dedup_id: "job:order:1" }),
      expect.objectContaining({
        event_name: "cutover.retry",
        attempts: 1,
        max_attempts: 3,
        backoff: { type: "fixed", delay: 60_000 },
        completed_subscriber_ids: ["sub-a"],
      }),
    ])
    const dueIn = (row: any) => new Date(row.available_at).getTime() - startedAt
    // Waiting events keep the time they were added.
    expect(dueIn(moved[0])).toBeLessThanOrEqual(0)
    // The remaining delay and backoff are kept.
    expect(dueIn(moved[2])).toBeGreaterThan(50_000)
    expect(dueIn(moved[2])).toBeLessThanOrEqual(60_000)
    expect(dueIn(moved[4])).toBeGreaterThan(50_000)

    // Due events are claimed in the order they were added to BullMQ, after
    // priority.
    const { rows: claimOrder } = await knex.raw(
      `SELECT data->>'n' AS n FROM event_bus_message
       WHERE available_at <= now()
       ORDER BY priority, available_at, id`
    )
    expect(claimOrder.map((row: any) => row.n)).toEqual(["2", "1", "4"])
  })

  it("keeps the order of waiting jobs added in the same millisecond", async () => {
    const server = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "server" }
    )
    buses.push(server)
    server.subscribe("cutover.event", async () => {})
    const count = 50
    await server.emit(
      Array.from({ length: count }, (_, n) => ({
        name: "cutover.event",
        data: { n },
      }))
    )

    await script.default({ container: containerWith(postgresBus()) })

    const { rows: claimOrder } = await knex.raw(
      `SELECT (data->>'n')::int AS n FROM event_bus_message
       ORDER BY priority, available_at, id`
    )
    expect(claimOrder.map((row: any) => row.n)).toEqual(
      Array.from({ length: count }, (_, n) => n)
    )
  })

  it("duplicates nothing when it runs again, even after a run stopped before removing the jobs", async () => {
    await fillQueue()
    const bus = postgresBus()
    const { drainQueuedEvents } = require("@medusajs/medusa/event-bus-redis")

    // A run that stores the jobs, then dies before removing them.
    await expect(
      drainQueuedEvents({ redisUrl }, async (jobs: unknown[]) => {
        await bus.importMessages(jobs)
        throw new Error("crashed")
      })
    ).rejects.toThrow("crashed")
    expect(await queuedJobs()).toBe(5)
    expect(await rows()).toHaveLength(5)

    await script.default({ container: containerWith(bus) })
    expect(await queuedJobs()).toBe(0)
    expect(await rows()).toHaveLength(5)

    await script.default({ container: containerWith(bus) })
    expect(await rows()).toHaveLength(5)
  })

  it("delivers each moved event once, running only the subscribers that had not succeeded", async () => {
    await fillQueue()
    await script.default({ container: containerWith(postgresBus()) })
    await knex.raw(`UPDATE event_bus_message SET available_at = now()`)

    const delivered: string[] = []
    const worker = postgresBus("worker")
    worker.subscribe(
      "cutover.event",
      async ({ data }: any) => {
        delivered.push(`event:${data.n}`)
      },
      { subscriberId: "sub-event" }
    )
    for (const id of ["sub-a", "sub-b"]) {
      worker.subscribe(
        "cutover.retry",
        async ({ data }: any) => {
          delivered.push(`${id}:${data.n}`)
        },
        { subscriberId: id }
      )
    }
    await hooks(worker).onApplicationStart()

    const deadline = Date.now() + 10_000
    while ((await rows()).length && Date.now() < deadline) {
      await sleep(50)
    }
    await sleep(200)

    expect(await rows()).toHaveLength(0)
    expect(delivered.sort()).toEqual([
      "event:1",
      "event:2",
      "event:3",
      "event:4",
      "sub-b:5",
    ])
  })
})
