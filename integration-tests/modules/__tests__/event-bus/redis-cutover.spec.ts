import { MedusaApp } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  defineConfig,
  Modules,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import { Queue, Worker } from "bullmq"
import path from "path"
import { setTimeout as sleep } from "timers/promises"

jest.setTimeout(60_000)

/**
 * The cutover from the Redis event bus to the Postgres one, against a real
 * Redis and Postgres: the sweeper moves the jobs queued in BullMQ, including
 * those added while it runs, loses none, and duplicates none when it moves
 * them again.
 */

const workerId = process.env.JEST_WORKER_ID ?? "1"
// A Redis database of its own: the sweeper reads the provider's default queue.
const redisUrl = (() => {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379")
  url.pathname = `/${10 + Number(workerId)}`
  return url.toString()
})()
// Nothing listens there.
const unreachableRedisUrl = "redis://localhost:1"
const dbName = `medusa-event-bus-cutover-${workerId}`
const QUEUE = "RedisEventBusService:events-queue"

const logger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  log: jest.fn(),
} as any
const logged = (level: "info" | "warn") =>
  logger[level].mock.calls.map(([message]: [string]) => message).join("\n")

const serviceOf = (mod: any) => (mod.default ?? mod).service
const redisModule = require("@medusajs/medusa/event-bus-redis")
const RedisEventBusService = serviceOf(redisModule)
const [redisLoader] = (redisModule.default ?? redisModule).loaders
const postgresModule = require("@medusajs/medusa/event-bus-postgres")
const PostgresEventBusService = serviceOf(postgresModule)
const { drainQueuedEvents, sweepQueuedEvents } = redisModule

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for the condition")
    }
    await sleep(20)
  }
}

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

  const sweepers: { stop(): Promise<void> }[] = []
  const sweep = (target: unknown, options: Record<string, unknown> = {}) => {
    const sweeper = sweepQueuedEvents(
      { redisUrl, logger, intervalMs: 100, ...options },
      target
    )
    sweepers.push(sweeper)
    return sweeper
  }
  // Sweeps until the queue is empty, then stops.
  const sweepAll = async (target: unknown) => {
    const sweeper = sweep(target)
    await waitFor(async () => (await queuedJobs()) === 0)
    await sleep(150)
    await sweeper.stop()
  }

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

  const savedEnv = { ...process.env }

  beforeEach(async () => {
    Object.values(logger).forEach((fn: any) => fn.mockClear())
    await redis.flushdb()
    await knex.raw(`TRUNCATE event_bus_message`)
  })

  afterEach(async () => {
    for (const sweeper of sweepers.splice(0)) {
      await sweeper.stop()
    }
    for (const bus of buses.splice(0)) {
      await hooks(bus).onApplicationPrepareShutdown?.()
      await hooks(bus).onApplicationShutdown?.()
    }
  })

  afterAll(async () => {
    process.env = savedEnv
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

  const redisServerBus = async () => {
    const server = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "server" }
    )
    buses.push(server)
    server.subscribe("cutover.event", async () => {})
    return server
  }

  it("moves every queued job with its progress, and removes it from BullMQ", async () => {
    await fillQueue()
    const startedAt = Date.now()

    await sweepAll(postgresBus())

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
    expect(logged("info")).toContain(
      'Moved 5 events from the Redis event bus queue "RedisEventBusService:events-queue"'
    )

    // Due events are claimed in the order they were added to BullMQ, after
    // priority.
    const { rows: claimOrder } = await knex.raw(
      `SELECT data->>'n' AS n FROM event_bus_message
       WHERE available_at <= now()
       ORDER BY priority, available_at, id`
    )
    expect(claimOrder.map((row: any) => row.n)).toEqual(["2", "1", "4"])
  })

  it("moves the jobs instances still running the Redis event bus add after a sweep", async () => {
    const server = await redisServerBus()
    sweep(postgresBus())

    for (const n of [1, 2, 3]) {
      await server.emit({ name: "cutover.event", data: { n } })
      await waitFor(async () => (await rows()).length === n)
    }

    expect(await queuedJobs()).toBe(0)
  })

  it("stops sweeping once nothing was found for its window", async () => {
    const server = await redisServerBus()
    sweep(postgresBus(), { intervalMs: 50, windowMs: 300 })
    await sleep(500)

    await server.emit({ name: "cutover.event", data: { n: 1 } })
    await sleep(300)

    expect(await queuedJobs()).toBe(1)
    expect(await rows()).toHaveLength(0)
  })

  it("keeps sweeping past its window while sweeps fail", async () => {
    const server = await redisServerBus()
    await server.emit({ name: "cutover.event", data: { n: 1 } })
    const bus = postgresBus()
    const failUntil = Date.now() + 600
    const failing = {
      importMessages: async (jobs: unknown[]) => {
        if (Date.now() < failUntil) {
          throw new Error("Postgres is down")
        }
        return bus.importMessages(jobs)
      },
    }

    sweep(failing, { intervalMs: 50, windowMs: 300 })

    await waitFor(async () => (await rows()).length === 1)
    expect(await queuedJobs()).toBe(0)
    expect(await redis.hlen(`${QUEUE}:drain-in-flight`)).toBe(0)
    expect(logged("warn")).toContain("Postgres is down")
  })

  it("keeps the order of waiting jobs added in the same millisecond", async () => {
    const server = await redisServerBus()
    const count = 50
    await server.emit(
      Array.from({ length: count }, (_, n) => ({
        name: "cutover.event",
        data: { n },
      }))
    )

    await sweepAll(postgresBus())

    const { rows: claimOrder } = await knex.raw(
      `SELECT (data->>'n')::int AS n FROM event_bus_message
       ORDER BY priority, available_at, id`
    )
    expect(claimOrder.map((row: any) => row.n)).toEqual(
      Array.from({ length: count }, (_, n) => n)
    )
  })

  it("keeps the order of jobs added in the same millisecond across batches", async () => {
    const server = await redisServerBus()
    const count = 50
    await server.emit(
      Array.from({ length: count }, (_, n) => ({
        name: "cutover.event",
        data: { n },
      }))
    )
    const bus = postgresBus()
    let batches = 0

    await drainQueuedEvents({ redisUrl, batchSize: 10 }, async (jobs: any) => {
      batches++
      await bus.importMessages(jobs)
    })

    expect(batches).toBeGreaterThan(1)
    const { rows: claimOrder } = await knex.raw(
      `SELECT (data->>'n')::int AS n FROM event_bus_message
       ORDER BY priority, available_at, id`
    )
    expect(claimOrder.map((row: any) => row.n)).toEqual(
      Array.from({ length: count }, (_, n) => n)
    )
  })

  it("leaves to a running Redis event bus worker the jobs it takes during the move", async () => {
    const server = await redisServerBus()
    await server.emit(
      [0, 1, 2].map((n) => ({ name: "cutover.event", data: { n } }))
    )

    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    let onTaken!: () => void
    const taken = new Promise<void>((resolve) => (onTaken = resolve))
    const takenByRedis: number[] = []
    const worker = new RedisEventBusService(
      {
        logger,
        ...(await loadRedis({ workerOptions: { concurrency: 1 } })),
      },
      {},
      { worker_mode: "worker" }
    )
    buses.push(worker)
    worker.subscribe("cutover.event", async ({ data }: any) => {
      takenByRedis.push(data.n)
      onTaken()
      await released
    })

    // The worker takes a job between the read and the removal.
    const remove = Queue.prototype.remove
    let started = false
    const removing = jest
      .spyOn(Queue.prototype, "remove")
      .mockImplementation(async function (this: Queue, ...args) {
        if (!started) {
          started = true
          await hooks(worker).onApplicationStart()
          await taken
        }
        return remove.apply(this, args)
      })

    try {
      sweep(postgresBus())
      await waitFor(async () => logged("info").includes("Moved"))

      expect(takenByRedis).toHaveLength(1)
      const moved = (await rows()).map((row: any) => row.data.n)
      expect(moved).toHaveLength(2)
      expect(moved).not.toContain(takenByRedis[0])
      expect(await queuedJobs()).toBe(0)
      expect(await redis.hlen(`${QUEUE}:drain-in-flight`)).toBe(0)
      expect(logged("info")).toContain(
        "1 were held by a Redis event bus worker, and left to it."
      )
      // A sweep while the worker still holds the job leaves it.
      await sleep(250)
      expect(await rows()).toHaveLength(2)
    } finally {
      removing.mockRestore()
      release()
    }
    await waitFor(async () => (await redis.llen(`${QUEUE}:active`)) === 0)
    expect(takenByRedis).toHaveLength(1)
  })

  it("moves the active jobs of a worker that stopped, and leaves those a running worker holds", async () => {
    const server = await redisServerBus()
    await server.emit(
      [1, 2, 3].map((n) => ({ name: "cutover.event", data: { n } }))
    )
    // Two jobs taken by workers: one whose lock expired with its worker, one
    // whose worker still runs.
    const worker = new Worker("events-queue", null, {
      prefix: "RedisEventBusService",
      connection: redis.duplicate(),
    })
    const orphan = await worker.getNextJob("gone")
    const held = await worker.getNextJob("running")
    await redis.del(`${QUEUE}:${orphan.id}:lock`)

    try {
      const bus = postgresBus()
      const result = await drainQueuedEvents(
        { redisUrl, includeOrphanedActive: true },
        async (jobs: unknown[]) => {
          await bus.importMessages(jobs)
        }
      )

      expect(result).toEqual({ moved: 2, skipped: 1, busy: false })
      expect((await rows()).map((row: any) => row.data.n).sort()).toEqual(
        [orphan.data.data.n, 3].sort()
      )
      expect(await redis.lrange(`${QUEUE}:active`, 0, -1)).toEqual([held.id])
    } finally {
      await worker.close(true)
    }
  })

  it("moves nothing while another sweep holds the lock", async () => {
    await fillQueue()
    await redis.set(`${QUEUE}:drain-lock`, "another sweep", "PX", 60_000)

    const result = await drainQueuedEvents(
      { redisUrl, exclusive: true },
      async () => {
        throw new Error("moved")
      }
    )

    expect(result).toEqual({ moved: 0, skipped: 0, busy: true })
    expect(await queuedJobs()).toBe(5)
    expect(await redis.get(`${QUEUE}:drain-lock`)).toBe("another sweep")
  })

  it("logs and retries when Redis is unreachable", async () => {
    const sweeper = sweep(postgresBus(), { redisUrl: unreachableRedisUrl })
    await waitFor(async () => logged("warn").includes("retrying"), 20_000)
    await sweeper.stop()

    expect(logged("warn")).toContain(
      "Couldn't move the events of the Redis event bus queue"
    )
  })

  it("skips a job whose deduplication id a pending event holds", async () => {
    const bus = postgresBus()
    bus.subscribe("cutover.event", async () => {})
    await bus.emit({
      name: "cutover.event",
      data: { n: 0 },
      options: { jobId: "order:1" },
    })
    await fillQueue()

    await sweepAll(bus)

    expect(await queuedJobs()).toBe(0)
    expect((await rows()).map((row: any) => row.data.n)).toEqual([
      0, 1, 2, 3, 5,
    ])
  })

  it("loses nothing when a sweep stops after removing jobs, and moves them at the next one", async () => {
    await fillQueue()
    const bus = postgresBus()

    // A sweep that removes the jobs, then fails to store them.
    await expect(
      drainQueuedEvents({ redisUrl }, async () => {
        throw new Error("crashed")
      })
    ).rejects.toThrow("crashed")
    expect(await queuedJobs()).toBe(0)
    expect(await redis.hlen(`${QUEUE}:drain-in-flight`)).toBe(5)
    expect(await rows()).toHaveLength(0)

    await sweepAll(bus)
    expect(await rows()).toHaveLength(5)
    expect(await redis.hlen(`${QUEUE}:drain-in-flight`)).toBe(0)
  })

  it("duplicates nothing when a sweep stops after storing jobs, while they are still stored", async () => {
    await fillQueue()
    const bus = postgresBus()

    // A sweep that stores the jobs, then dies before forgetting them.
    await expect(
      drainQueuedEvents({ redisUrl }, async (jobs: unknown[]) => {
        await bus.importMessages(jobs)
        throw new Error("crashed")
      })
    ).rejects.toThrow("crashed")
    expect(await rows()).toHaveLength(5)

    await drainQueuedEvents({ redisUrl }, async (jobs: unknown[]) => {
      await bus.importMessages(jobs)
    })
    expect(await rows()).toHaveLength(5)
    expect(await redis.hlen(`${QUEUE}:drain-in-flight`)).toBe(0)
  })

  it("delivers each moved event once, running only the subscribers that had not succeeded", async () => {
    await fillQueue()
    await sweepAll(postgresBus())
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

  it("moves the queue through the Redis event bus defineConfig registers on Cloud next to the Postgres one", async () => {
    await fillQueue()
    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = redisUrl
    process.env.MEDUSA_CLOUD_MOVE_REDIS_EVENT_BUS_QUEUE = "true"
    const { modules } = defineConfig({
      modules: [
        {
          resolve: "@medusajs/medusa/event-bus-postgres",
          options: { pollIntervalMs: 50 },
        },
      ],
    })
    process.env = { ...savedEnv }

    const app = await MedusaApp({
      workerMode: "shared",
      modulesConfig: {
        [Modules.EVENT_BUS]: modules![Modules.EVENT_BUS],
        event_bus_redis_queue: modules!.event_bus_redis_queue,
      } as any,
      injectedDependencies: {
        [ContainerRegistrationKeys.PG_CONNECTION]: knex,
        [ContainerRegistrationKeys.LOGGER]: logger,
      },
    })
    try {
      expect(app.modules.event_bus_redis_queue).toBeInstanceOf(
        RedisEventBusService
      )
      expect(app.modules[Modules.EVENT_BUS]).toBeInstanceOf(
        PostgresEventBusService
      )

      await app.onApplicationStart()
      await waitFor(async () => (await rows()).length === 5)

      expect(await queuedJobs()).toBe(0)
      expect(logged("info")).toContain(
        `Moved 5 events from the Redis event bus queue "RedisEventBusService:events-queue" to the application's event bus.`
      )
    } finally {
      await app.onApplicationPrepareShutdown()
      await app.onApplicationShutdown()
    }
  })
})
