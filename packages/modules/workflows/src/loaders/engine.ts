import { asValue } from "@medusajs/framework/awilix"
import type {
  ConfigModule,
  IEventBusModuleService,
  LoaderOptions,
  Logger,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createEngine,
  createOutbox,
  createRedisNotifier,
  EngineConfig,
  MemoryStore,
  Notifier,
  Store,
} from "@medusajs/workflow-engine"
import {
  fromKnex,
  PostgresStore,
  SqlClient,
} from "@medusajs/workflow-engine/postgres"
import { acquireShared } from "@medusajs/framework/utils/distributed-dispatcher"
import { createEventPublisher } from "../events/event-group-router"
import { tracingExtension } from "../middleware/tracing"
import type { WorkflowsModuleOptions } from "../types"
import { checkLegacyExecutions } from "./check-legacy-executions"
import {
  ApplicationKnex,
  createEngineKnex,
  enginePoolSize,
  notifierChannel,
} from "./engine-pool"

/**
 * What the engine loader hands the module service for starting and stopping
 * the engine.
 */
export type WorkflowEngineLifecycle = {
  shutdownGraceMs?: number
  /**
   * Destroys the pools opened for the engine.
   */
  close?: () => Promise<void>
  checkLegacyExecutions?: () => Promise<void>
}

function createNotifier(
  options: WorkflowsModuleOptions,
  channel: string | undefined,
  logger?: Logger
): { notifier?: Notifier; close?: () => void } {
  const notifier = options.notifier
  if (!notifier) {
    return {}
  }
  if (notifier.type !== "redis" || !notifier.url) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      'The notifier of the workflows module must be { type: "redis", url: "..." }.'
    )
  }
  // One notifier per Redis and channel in a process, shared with other
  // consumers of the same database.
  const shared = acquireShared(
    `redis-notifier:${notifier.url}#${channel ?? ""}`,
    () => connectRedisNotifier(notifier.url!, channel, logger),
    (connection) => connection.close()
  )
  return {
    notifier: shared.value.notifier,
    close: () => void shared.release(),
  }
}

function connectRedisNotifier(
  url: string,
  channel: string | undefined,
  logger?: Logger
) {
  // Loaded only when a notifier is configured.
  const Redis = require("ioredis")
  const connect = () => {
    const client = new Redis(url, { lazyConnect: true })
    // ioredis reconnects by itself; without a listener a dropped connection
    // is reported as an unhandled error event. Polling covers the gap.
    let reported = false
    client.on("error", (error: Error) => {
      if (!reported) {
        reported = true
        logger?.warn(`Workflow engine notifier lost Redis: ${error.message}`)
      }
    })
    client.on("ready", () => {
      reported = false
    })
    return client
  }
  const publisher = connect()
  const subscriber = connect()
  return {
    notifier: createRedisNotifier({ publisher, subscriber, channel }),
    close: () => {
      publisher.disconnect()
      subscriber.disconnect()
    },
  }
}

/**
 * The store runs are kept in. `client` is the engine's Postgres client, when
 * runs are stored in Postgres, and `close` destroys the pools opened for it.
 */
function createStore(
  options: WorkflowsModuleOptions,
  knex: ApplicationKnex | undefined,
  configModule: ConfigModule | undefined
): { store: Store; client?: SqlClient; close?: () => Promise<void> } {
  const storeType = options.store ?? (knex ? "postgres" : "memory")
  if (storeType === "memory") {
    return { store: new MemoryStore() }
  }
  if (!knex) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      'The workflows module is configured with store "postgres", but no database connection is available. Set the database URL or use store "memory".'
    )
  }

  const clientOptions = { preparedStatements: !!options.preparedStatements }
  // The pool queue dispatchers share in this process, on this database.
  const channel = notifierChannel(configModule, knex)
  const sharedPool = channel
    ? acquireShared(
        `queue-pool:${channel}`,
        () =>
          createEngineKnex(configModule, knex, {
            max: enginePoolSize(options.maxConcurrentRuns),
          }),
        (pool) => pool?.destroy()
      )
    : undefined
  const engineKnex =
    sharedPool?.value ??
    createEngineKnex(configModule, knex, {
      max: enginePoolSize(options.maxConcurrentRuns),
    })
  const heartbeatKnex = engineKnex
    ? createEngineKnex(configModule, knex, { max: 1 })
    : undefined
  const client = fromKnex(engineKnex ?? knex, clientOptions)
  const store = new PostgresStore({
    client,
    heartbeatClient: heartbeatKnex
      ? fromKnex(heartbeatKnex, clientOptions)
      : undefined,
    queryClient: fromKnex(knex),
  })
  const close = engineKnex
    ? async () => {
        await Promise.all([
          sharedPool ? sharedPool.release() : engineKnex.destroy(),
          heartbeatKnex?.destroy(),
        ])
      }
    : undefined
  return { store, client, close }
}

export default async function engineLoader({
  container,
  options = {},
  logger,
}: LoaderOptions<WorkflowsModuleOptions>) {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION, {
    allowUnregistered: true,
  }) as ApplicationKnex | undefined
  const configModule = container.resolve<ConfigModule>(
    ContainerRegistrationKeys.CONFIG_MODULE,
    { allowUnregistered: true }
  )
  const {
    store,
    client,
    close: closeStore,
  } = createStore(options, knex, configModule)
  const { notifier, close: closeNotifier } = client
    ? createNotifier(options, notifierChannel(configModule, knex), logger)
    : {}
  const workerMode = configModule?.projectConfig?.workerMode ?? "shared"

  // Grouped events are staged with the run and published, through the event
  // bus, when the root run succeeds.
  const outbox = createOutbox(store, {
    publish: createEventPublisher(() =>
      container.resolve<IEventBusModuleService>(Modules.EVENT_BUS, {
        allowUnregistered: true,
      })
    ),
    groupOf: (run) => run.context?.eventGroupId as string | undefined,
    releases: (run) => !run.context?.preventReleaseEvents,
    quiet: options.quietWhenIdle,
    logger,
  })

  const config: EngineConfig = {
    store,
    instanceId: options.instanceId,
    mode: workerMode,
    pollIntervalMs: options.pollIntervalMs,
    fallbackPollIntervalMs: options.fallbackPollIntervalMs,
    handlePollIntervalMs: options.handlePollIntervalMs,
    quietWhenIdle: options.quietWhenIdle,
    maxConcurrentRuns: options.maxConcurrentRuns,
    recovery:
      options.recovery === false || !client ? false : (options.recovery ?? {}),
    notifier,
    outbox,
    extensions: [tracingExtension()],
    logger: logger
      ? {
          error: (message, error) =>
            logger.error(
              error
                ? `${message}: ${(error as Error)?.stack ?? error}`
                : message
            ),
          warn: (message) => logger.warn(message),
        }
      : undefined,
  }

  const lifecycle: WorkflowEngineLifecycle = {
    shutdownGraceMs: options.shutdownGraceMs,
    close: async () => {
      closeNotifier?.()
      await closeStore?.()
    },
    // Checked by the instances serving requests, not by every worker.
    checkLegacyExecutions:
      client && logger && workerMode !== "worker"
        ? () => checkLegacyExecutions(client, logger)
        : undefined,
  }

  container.register({
    workflowEngine: asValue(createEngine(config)),
    workflowOutbox: asValue(outbox),
    workflowEngineLifecycle: asValue(lifecycle),
  })
}
