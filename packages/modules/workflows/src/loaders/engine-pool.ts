import type { ConfigModule } from "@medusajs/framework/types"
import { ModulesSdkUtils } from "@medusajs/framework/utils"

const DEFAULT_MAX_CONCURRENT_RUNS = 50
const RUNS_PER_CONNECTION = 10
const MIN_ENGINE_POOL = 2
const MAX_ENGINE_POOL = 10
const NOTIFIER_CHANNEL_PREFIX = "workflow_engine"

/**
 * Connections for checkpoints: one per ten runs an instance drives at once,
 * at least two and at most ten. Checkpoints are single short statements.
 */
export function enginePoolSize(maxConcurrentRuns: number | undefined) {
  const runs = maxConcurrentRuns ?? DEFAULT_MAX_CONCURRENT_RUNS
  return Math.min(
    MAX_ENGINE_POOL,
    Math.max(MIN_ENGINE_POOL, Math.ceil(runs / RUNS_PER_CONNECTION))
  )
}

/**
 * The application's knex instance, as the engine loader resolves it.
 */
export type ApplicationKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<unknown>
}

export type EngineKnex = ModulesSdkUtils.DispatcherKnex

/**
 * A pool for the workflow engine, separate from the application's, see
 * `createDispatcherPool`. The heartbeat pool is one of these with a single
 * connection, so checkpoints cannot delay a lease renewal.
 */
export function createEngineKnex(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
): EngineKnex | undefined {
  return ModulesSdkUtils.createDispatcherPool(configModule, shared, pool)
}

/**
 * The engine's checkpoint pool, shared with the other dispatchers of this
 * process on the same database, see `acquireDispatcherPool`.
 */
export function acquireEngineKnex(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined,
  options: { max?: number; logger?: { warn(message: string): void } } = {}
) {
  return ModulesSdkUtils.acquireDispatcherPool(configModule, shared, options)
}

/**
 * The Redis notifier's channel prefix, see `databaseChannel`.
 */
export function notifierChannel(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined
): string {
  return (
    ModulesSdkUtils.databaseChannel(
      NOTIFIER_CHANNEL_PREFIX,
      configModule,
      shared
    ) ?? NOTIFIER_CHANNEL_PREFIX
  )
}
