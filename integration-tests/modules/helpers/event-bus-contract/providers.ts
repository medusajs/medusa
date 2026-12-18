import type { IPostgresEventBusService } from "@medusajs/medusa/event-bus-postgres"
import { IEventBusModuleService } from "@medusajs/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ModulesSdkUtils,
} from "@medusajs/utils"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import path from "path"
import { CreateBusOptions, EventBusContractProvider, runId } from "./types"

const logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  log: () => {},
} as any

type Hooks = {
  onApplicationStart?: () => Promise<void>
  onApplicationPrepareShutdown?: () => Promise<void>
  onApplicationShutdown?: () => Promise<void>
}

const hooks = (bus: IEventBusModuleService) =>
  ((bus as any).__hooks ?? {}) as Hooks

const serviceOf = (mod: any) => (mod.default ?? mod).service

// Runs a provider's loader as the app does, and returns what it registers.
const runLoader = async (
  loader: (options: any) => Promise<void>,
  options: Record<string, unknown>,
  resolve: (key: string) => unknown = () => undefined
) => {
  const registered: Record<string, unknown> = {}
  await loader({
    container: {
      resolve,
      register: (resolvers: Record<string, { resolve: () => unknown }>) => {
        for (const [key, resolver] of Object.entries(resolvers)) {
          registered[key] = resolver.resolve()
        }
      },
    },
    logger,
    options,
  })
  return registered
}

export const localProvider = (): EventBusContractProvider => {
  const LocalEventBusService = serviceOf(
    require("@medusajs/medusa/event-bus-local")
  )

  return {
    name: "local",
    behaviour: {
      crossInstance: false,
      messageOptions: "ignored",
      interceptors: "at-delivery",
      retries: "none",
      priority: "ignored",
      dedup: "none",
      ordering: "ignored",
      failedDeliveries: "dropped",
      subscriberTimeoutMs: "none",
      concurrency: "ignored",
      shutdown: "doesn't-wait",
      crashRecovery: "lost",
    },
    createBus: async ({ workerMode = "shared" }: CreateBusOptions = {}) =>
      new LocalEventBusService({ logger }, {}, { worker_mode: workerMode }),
    start: async () => {},
    // Every local bus of a process shares one EventEmitter.
    shutdown: async (bus) => {
      ;(bus as any).eventEmitter_.removeAllListeners()
    },
    reset: async () => {},
  }
}

export const redisProvider = (): EventBusContractProvider => {
  const redisModule = require("@medusajs/medusa/event-bus-redis")
  const RedisEventBusService = serviceOf(redisModule)
  const [loader] = (redisModule.default ?? redisModule).loaders
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379"
  const queueName = `event-bus-contract-${runId}`
  let admin: any
  let queue: any

  // The provider's loader opens the connection, as when the app loads it.
  const load = (options: Record<string, unknown> = {}) =>
    runLoader(loader, { redisUrl, queueName, ...options })

  return {
    name: "redis",
    behaviour: {
      crossInstance: true,
      messageOptions: "read",
      interceptors: "at-emit",
      retries: "failed-only",
      priority: "honoured",
      dedup: "ttl",
      ordering: "ignored",
      failedDeliveries: "dropped",
      subscriberTimeoutMs: "none",
      concurrency: "honoured",
      shutdown: "waits",
      crashRecovery: "redelivered",
    },
    setup: async () => {
      const registered = await load()
      admin = registered.eventBusRedisConnection
      // A server bus has no worker, so this is only a handle on the queue.
      queue = (
        new RedisEventBusService(
          { logger, ...registered },
          {},
          { worker_mode: "server" }
        ) as any
      ).queue_
    },
    teardown: async () => {
      await queue?.close()
      admin?.disconnect()
    },
    createBus: async ({
      workerMode = "shared",
      concurrency = 10,
      jobOptions = {},
      fastCrashRecovery,
    }: CreateBusOptions = {}) =>
      new RedisEventBusService(
        {
          logger,
          ...(await load({
            workerOptions: {
              concurrency,
              // A lock lapses 1s after its worker dies, and other workers
              // look for lapsed locks every 500ms.
              ...(fastCrashRecovery
                ? { lockDuration: 1_000, stalledInterval: 500 }
                : {}),
            },
            jobOptions,
          })),
        },
        {},
        { worker_mode: workerMode }
      ),
    start: async (bus) => {
      await hooks(bus).onApplicationStart?.()
    },
    shutdown: async (bus) => {
      await hooks(bus).onApplicationPrepareShutdown?.()
      await hooks(bus).onApplicationShutdown?.()
    },
    reset: async () => {
      const keys = [
        ...(await admin.keys(`RedisEventBusService:${queueName}:*`)),
        ...(await admin.keys(`staging:contract-${runId}-*`)),
      ]
      if (keys.length) {
        await admin.del(...keys)
      }
    },
    pendingCount: async () => {
      const counts = await queue.getJobCounts(
        "active",
        "waiting",
        "delayed",
        "prioritized",
        "waiting-children"
      )
      return Object.values(counts as Record<string, number>).reduce(
        (sum, count) => sum + count,
        0
      )
    },
    // A forced close stops renewing the job's lock without finishing the job,
    // as the process dying would.
    crash: async (bus) => {
      await (bus as any).bullWorker_.close(true)
    },
  }
}

export const postgresProvider = (): EventBusContractProvider => {
  const postgresModule = require("@medusajs/medusa/event-bus-postgres")
  const PostgresEventBusService = serviceOf(postgresModule)
  const [loader] = (postgresModule.default ?? postgresModule).loaders
  const migrationsPath = path.join(
    path.dirname(postgresModule.discoveryPath),
    "migrations"
  )
  const SUBSCRIBER_TIMEOUT_MS = 500
  const dbName = `medusa-event-bus-contract-${runId}`
  let knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>

  // Without `DROP DATABASE ... WITH (FORCE)`, which needs Postgres 13.
  const dropDatabase = async () => {
    const admin = ModulesSdkUtils.createPgConnection({
      clientUrl: TestDatabaseUtils.getDatabaseURL("postgres"),
      schema: "public",
    })
    try {
      await admin.raw(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
          WHERE datname = ? AND pid <> pg_backend_pid()`,
        [dbName]
      )
      await admin.raw(`DROP DATABASE IF EXISTS "${dbName}"`)
    } finally {
      await admin.destroy()
    }
  }

  const shutdown = async (bus: IEventBusModuleService) => {
    await hooks(bus).onApplicationPrepareShutdown?.()
    await hooks(bus).onApplicationShutdown?.()
  }
  const deadLetterBus = (bus: IEventBusModuleService) =>
    bus as IPostgresEventBusService

  return {
    name: "postgres",
    behaviour: {
      crossInstance: true,
      messageOptions: "read",
      interceptors: "at-emit",
      retries: "failed-only",
      priority: "honoured",
      dedup: "while-pending",
      ordering: "per-key",
      failedDeliveries: "kept",
      subscriberTimeoutMs: SUBSCRIBER_TIMEOUT_MS,
      concurrency: "honoured",
      shutdown: "waits",
      crashRecovery: "redelivered",
    },
    setup: async () => {
      await dropDatabase()
      const admin = ModulesSdkUtils.createPgConnection({
        clientUrl: TestDatabaseUtils.getDatabaseURL("postgres"),
        schema: "public",
      })
      try {
        await admin.raw(`CREATE DATABASE "${dbName}"`)
      } finally {
        await admin.destroy()
      }
      const database = { clientUrl: TestDatabaseUtils.getDatabaseURL(dbName) }
      // As `db:migrate` does.
      await ModulesSdkUtils.buildMigrationScript({
        moduleName: Modules.EVENT_BUS,
        pathToMigrations: migrationsPath,
      })({ options: { database }, logger } as any)
      knex = ModulesSdkUtils.createPgConnection({
        ...database,
        schema: "public",
      })
    },
    teardown: async () => {
      await knex?.destroy()
      await dropDatabase()
    },
    createBus: async ({
      workerMode = "shared",
      concurrency = 10,
      jobOptions,
    }: CreateBusOptions = {}) =>
      new PostgresEventBusService(
        {
          logger,
          // The app's shared connection, as the app registers it.
          ...(await runLoader(loader, {}, (key) =>
            key === ContainerRegistrationKeys.PG_CONNECTION ? knex : undefined
          )),
        },
        {
          pollIntervalMs: 50,
          subscriberTimeoutMs: SUBSCRIBER_TIMEOUT_MS,
          concurrency,
          jobOptions,
        },
        { worker_mode: workerMode }
      ),
    start: async (bus) => {
      await hooks(bus).onApplicationStart?.()
    },
    shutdown,
    reset: async () => {
      await knex.raw(`TRUNCATE event_bus_message`)
    },
    pendingCount: async () => {
      const { rows } = await knex.raw(
        `SELECT count(*)::int AS count FROM event_bus_message
          WHERE status NOT IN ('dead', 'grouped')`
      )
      return rows[0].count
    },
    // Takes the rows from the bus, so its shutdown hands nothing back, then
    // ends their lease as its expiry would.
    crash: async (bus) => {
      await knex.raw(
        `UPDATE event_bus_message SET owner = 'evbus_crashed'
          WHERE owner IS NOT NULL`
      )
      await shutdown(bus)
      await knex.raw(
        `UPDATE event_bus_message SET available_at = now()
          WHERE owner = 'evbus_crashed'`
      )
    },
    deadLetters: {
      list: (bus, eventName) =>
        deadLetterBus(bus).listDeadLetters({ eventName }),
      retry: (bus, ids) => deadLetterBus(bus).retryDeadLetters(ids),
    },
  }
}
