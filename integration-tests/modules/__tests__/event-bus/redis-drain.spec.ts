import { MedusaApp } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  defineConfig,
  Modules,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import path from "path"
import { setTimeout as sleep } from "timers/promises"

jest.setTimeout(60_000)

/**
 * The switch from the Redis event bus to the Postgres one on Medusa Cloud,
 * against a real Redis and Postgres: the Redis event bus that defineConfig
 * registers in drain mode delivers the jobs left in BullMQ with the Postgres
 * event bus's subscribers, while new events go to Postgres.
 */

const workerId = process.env.JEST_WORKER_ID ?? "1"
// A Redis database of its own: the drain reads the provider's default queue.
const redisUrl = (() => {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379")
  url.pathname = `/${10 + Number(workerId)}`
  return url.toString()
})()
const dbName = `medusa-event-bus-drain-${workerId}`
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

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for the condition")
    }
    await sleep(20)
  }
}

async function loadRedis() {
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
    options: { redisUrl },
  })
  return registered
}

const hooks = (bus: any) => bus.__hooks ?? {}

describe("Draining the Redis event bus after switching to the Postgres event bus", () => {
  let knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>
  let redis: any
  const buses: any[] = []
  const savedEnv = { ...process.env }

  const queuedJobs = async () =>
    (await redis.llen(`${QUEUE}:wait`)) +
    (await redis.zcard(`${QUEUE}:prioritized`)) +
    (await redis.zcard(`${QUEUE}:delayed`)) +
    (await redis.llen(`${QUEUE}:active`))

  const rows = async () =>
    (await knex.raw(`SELECT event_name, data FROM event_bus_message`)).rows

  // An instance still on the Redis event bus, which only emits.
  const oldInstance = async () => {
    const bus = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "server" }
    )
    buses.push(bus)
    bus.subscribe("drain.event", async () => {})
    bus.subscribe("drain.retry", async () => {})
    return bus
  }

  // The modules defineConfig registers on Cloud for the switch.
  const startSwitchedApp = async (
    workerMode: "shared" | "server",
    subscribe: (eventBus: any) => void
  ) => {
    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = redisUrl
    process.env.MEDUSA_CLOUD_EVENT_BUS = "postgres"
    process.env.MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE = "redis"
    let modules: Record<string, any>
    try {
      modules = defineConfig({}).modules as Record<string, any>
    } finally {
      process.env = { ...savedEnv }
    }
    const eventBus = modules[Modules.EVENT_BUS]

    const app = await MedusaApp({
      workerMode,
      modulesConfig: {
        [Modules.EVENT_BUS]: {
          ...eventBus,
          options: { ...eventBus.options, pollIntervalMs: 50 },
        },
        event_bus_redis_drain: modules.event_bus_redis_drain,
      } as any,
      injectedDependencies: {
        [ContainerRegistrationKeys.PG_CONNECTION]: knex,
        [ContainerRegistrationKeys.LOGGER]: logger,
      },
    })
    subscribe(app.modules[Modules.EVENT_BUS])
    await app.onApplicationStart()
    return app
  }

  const apps: any[] = []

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
    Object.values(logger).forEach((fn: any) => fn.mockClear())
    await redis.flushdb()
    await knex.raw(`TRUNCATE event_bus_message`)
  })

  afterEach(async () => {
    for (const app of apps.splice(0)) {
      await app.onApplicationPrepareShutdown()
      await app.onApplicationShutdown()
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

  it("delivers the jobs left in Redis with the Postgres event bus's subscribers, keeping their progress, and sends new events to Postgres", async () => {
    // A job that failed its first attempt, with one of its two subscribers
    // done, waiting for its retry.
    const retrying = new RedisEventBusService(
      { logger, ...(await loadRedis()) },
      {},
      { worker_mode: "shared" }
    )
    retrying.subscribe("drain.retry", async () => {}, { subscriberId: "sub-a" })
    retrying.subscribe(
      "drain.retry",
      async () => {
        throw new Error("fails")
      },
      { subscriberId: "sub-b" }
    )
    await hooks(retrying).onApplicationStart()
    await retrying.emit(
      { name: "drain.retry", data: { n: 5 } },
      { attempts: 3, backoff: { type: "fixed", delay: 1_000 } }
    )
    await waitFor(async () => (await redis.zcard(`${QUEUE}:delayed`)) === 1)
    await hooks(retrying).onApplicationPrepareShutdown?.()
    await hooks(retrying).onApplicationShutdown?.()

    const old = await oldInstance()
    await old.emit([
      { name: "drain.event", data: { n: 1 } },
      { name: "drain.event", data: { n: 2 }, options: { priority: 5 } },
      { name: "drain.event", data: { n: 3 }, options: { delay: 500 } },
    ])
    expect(await queuedJobs()).toBe(4)

    const delivered: string[] = []
    const app = await startSwitchedApp("shared", (eventBus) => {
      expect(eventBus).toBeInstanceOf(PostgresEventBusService)
      eventBus.subscribe("drain.event", async ({ data }: any) => {
        delivered.push(`event:${data.n}`)
      })
      for (const id of ["sub-a", "sub-b"]) {
        eventBus.subscribe(
          "drain.retry",
          async ({ data }: any) => {
            delivered.push(`${id}:${data.n}`)
          },
          { subscriberId: id }
        )
      }
    })
    apps.push(app)
    expect(app.modules.event_bus_redis_drain).toBeInstanceOf(
      RedisEventBusService
    )

    // Added by an instance still on the Redis event bus during the deploy.
    await old.emit({ name: "drain.event", data: { n: 4 } })
    // Emitted by the switched instance.
    await app.modules[Modules.EVENT_BUS].emit({
      name: "drain.event",
      data: { n: 6 },
    })

    await waitFor(async () => delivered.length === 6)
    expect(delivered.sort()).toEqual([
      "event:1",
      "event:2",
      "event:3",
      "event:4",
      "event:6",
      // Only the subscriber that had failed runs again.
      "sub-b:5",
    ])
    await waitFor(async () => (await queuedJobs()) === 0)
    expect(logged("info")).toMatch(
      /The Redis event bus has \d+ events left to deliver/
    )
  })

  it("delivers nothing from Redis on a server instance", async () => {
    const old = await oldInstance()
    await old.emit({ name: "drain.event", data: { n: 1 } })
    const delivered: unknown[] = []

    apps.push(
      await startSwitchedApp("server", (eventBus) => {
        eventBus.subscribe("drain.event", async (event: unknown) => {
          delivered.push(event)
        })
      })
    )
    await sleep(500)

    expect(delivered).toHaveLength(0)
    expect(await queuedJobs()).toBe(1)
    expect(await rows()).toHaveLength(0)
  })
})
