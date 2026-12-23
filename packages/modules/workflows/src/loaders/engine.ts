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
  EngineConfig,
  MemoryStore,
  Notifier,
  NotifierMessage,
  Store,
} from "@medusajs/workflow-engine"
import {
  fromKnex,
  PostgresStore,
  SqlClient,
} from "@medusajs/workflow-engine/postgres"
import { acquireRedisNotifier } from "@medusajs/framework/utils/distributed-dispatcher"
import { createEventPublisher } from "../events/event-group-router"
import { tracingExtension } from "../middleware/tracing"
import type { WorkflowsModuleOptions } from "../types"
import { checkLegacyExecutions } from "./check-legacy-executions"
import {
  acquireEngineKnex,
  ApplicationKnex,
  createEngineKnex,
  EngineKnex,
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
  channel: string,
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
  // Shared with other consumers in this process on the same Redis and
  // channel.
  const shared = acquireRedisNotifier<
    Exclude<NotifierMessage, { type: "wake" }>
  >({
    url: notifier.url,
    channel,
    // Loaded only when a notifier is configured.
    connect: (url) => {
      const Redis = require("ioredis")
      return new Redis(url, { lazyConnect: true })
    },
    onConnectionLost: (error) =>
      logger?.warn(`Workflow engine notifier lost Redis: ${error.message}`),
  })
  return {
    notifier: shared.value,
    close: () => void shared.release(),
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
  const enginePool = acquireEngineKnex(configModule, knex, {
    max: enginePoolSize(options.maxConcurrentRuns),
  })
  let heartbeatKnex: EngineKnex | undefined
  const close = async () => {
    await Promise.all([enginePool.release(), heartbeatKnex?.destroy()])
  }
  try {
    const engineKnex = enginePool.value
    heartbeatKnex = engineKnex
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
    return { store, client, close }
  } catch (error) {
    void close().catch(() => undefined)
    throw error
  }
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
  let notifierHandle: ReturnType<typeof createNotifier> = {}
  try {
    if (client) {
      notifierHandle = createNotifier(
        options,
        notifierChannel(configModule, knex),
        logger
      )
    }
  } catch (error) {
    await closeStore?.()
    throw error
  }
  const { notifier, close: closeNotifier } = notifierHandle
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
