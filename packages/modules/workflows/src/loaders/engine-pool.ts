import type { ConfigModule } from "@medusajs/framework/types"
import { ModulesSdkUtils } from "@medusajs/framework/utils"
import {
  acquireDispatcherPool,
  ApplicationKnex,
  createDispatcherPool,
  databaseChannel,
} from "@medusajs/framework/utils/distributed-dispatcher"

const DEFAULT_MAX_CONCURRENT_RUNS = 50
const RUNS_PER_CONNECTION = 10
const MIN_ENGINE_POOL = 2
const MAX_ENGINE_POOL = 10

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

export type { ApplicationKnex }

export type EngineKnex = ReturnType<typeof ModulesSdkUtils.createPgConnection>

const driver = {
  createPgConnection: ModulesSdkUtils.createPgConnection,
  stripSslMode: (url: string | undefined) =>
    ModulesSdkUtils.stripSslMode(url) || undefined,
}

/**
 * A pool for the workflow engine, separate from the application's: one for
 * checkpoints, sized by `enginePoolSize`, and one of a single connection for
 * heartbeats, so checkpoints cannot delay a lease renewal. Returns undefined
 * when there is no database configuration to copy, and the caller keeps using
 * the shared connection.
 */
export function createEngineKnex(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
): EngineKnex | undefined {
  return createDispatcherPool(driver, configModule, shared, pool)
}

/**
 * The engine's checkpoint pool, shared with the other queue dispatchers of
 * this process on the same database, see `acquireDispatcherPool`.
 */
export function acquireEngineKnex(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
) {
  return acquireDispatcherPool(driver, configModule, shared, pool)
}

/**
 * The Redis notifier's channel prefix, see `databaseChannel`.
 */
export function notifierChannel(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined
): string | undefined {
  return databaseChannel(driver, "workflow_engine", configModule, shared)
}
