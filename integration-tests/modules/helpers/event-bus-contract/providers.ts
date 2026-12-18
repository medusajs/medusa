import { IEventBusModuleService } from "@medusajs/types"
import { Modules, ModulesSdkUtils } from "@medusajs/utils"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import path from "path"
import { CreateBusOptions, EventBusContractProvider } from "./types"

const workerId = process.env.JEST_WORKER_ID ?? "1"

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
  const queueName = `event-bus-contract-${workerId}`
  let admin: any

  // The provider's loader opens the connection, as when the app loads it.
  const load = async (options: Record<string, unknown> = {}) => {
    const registered: Record<string, unknown> = {}
    await loader({
      container: {
        register: (resolvers: Record<string, { resolve: () => unknown }>) => {
          for (const [key, resolver] of Object.entries(resolvers)) {
            registered[key] = resolver.resolve()
          }
        },
      },
      logger,
      options: { redisUrl, queueName, ...options },
    })
    return registered
  }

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
    },
    setup: async () => {
      admin = (await load()).eventBusRedisConnection
    },
    teardown: async () => {
      admin?.disconnect()
    },
    createBus: async ({
      workerMode = "shared",
      concurrency = 10,
      jobOptions = {},
    }: CreateBusOptions = {}) =>
      new RedisEventBusService(
        {
          logger,
          ...(await load({ workerOptions: { concurrency }, jobOptions })),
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
        ...(await admin.keys(`staging:contract-${workerId}-*`)),
      ]
      if (keys.length) {
        await admin.del(...keys)
      }
    },
  }
}

export const postgresProvider = (): EventBusContractProvider => {
  const postgresModule = require("@medusajs/medusa/event-bus-postgres")
  const PostgresEventBusService = serviceOf(postgresModule)
  const migrationsPath = path.join(
    path.dirname(postgresModule.discoveryPath),
    "migrations"
  )
  const dbName = `medusa-event-bus-contract-${workerId}`
  let knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>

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
      subscriberTimeoutMs: 500,
    },
    setup: async () => {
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
    },
    createBus: async ({
      workerMode = "shared",
      concurrency = 10,
      jobOptions,
    }: CreateBusOptions = {}) =>
      new PostgresEventBusService(
        { logger, eventBusPostgresConnection: knex },
        {
          pollIntervalMs: 50,
          subscriberTimeoutMs: 500,
          concurrency,
          jobOptions,
        },
        { worker_mode: workerMode }
      ),
    start: async (bus) => {
      await hooks(bus).onApplicationStart?.()
    },
    shutdown: async (bus) => {
      await hooks(bus).onApplicationShutdown?.()
    },
    reset: async () => {
      await knex.raw(`TRUNCATE event_bus_message`)
    },
  }
}
