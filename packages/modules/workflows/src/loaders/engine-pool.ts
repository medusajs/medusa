import { createHash } from "crypto"
import type { ConfigModule } from "@medusajs/framework/types"
import { ModulesSdkUtils } from "@medusajs/framework/utils"

/**
 * The engine's own pools: one for checkpoints, sized by `enginePoolSize`, and
 * one of a single connection for heartbeats, so checkpoints cannot delay a
 * lease renewal. `min: 0` opens nothing until the engine needs a connection;
 * a 5s heartbeat sits inside the 30s idle timeout. The acquire timeout is far
 * inside the 30s lease, so a pool that is busy fails the heartbeat and the
 * next one retries.
 */
const ENGINE_POOL = {
  min: 0,
  max: 2,
  idleTimeoutMillis: 30_000,
}

/**
 * How long a statement waits for a busy pool. The pool's acquire timeout also
 * covers opening a connection, so the connect timeout is added to it: a
 * connection opened after the pool sat idle gets its whole connect timeout.
 */
const ACQUIRE_WAIT_MS = 2_000
// The connect timeout `createPgConnection` uses when none is configured.
const DEFAULT_CONNECT_TIMEOUT_MS = 5_000

const DEFAULT_MAX_CONCURRENT_RUNS = 50
const RUNS_PER_CONNECTION = 10
const MAX_ENGINE_POOL = 10

/**
 * Connections for checkpoints: one per ten runs an instance drives at once,
 * at least two and at most ten. Checkpoints are single short statements.
 */
export function enginePoolSize(maxConcurrentRuns: number | undefined) {
  const runs = maxConcurrentRuns ?? DEFAULT_MAX_CONCURRENT_RUNS
  return Math.min(
    MAX_ENGINE_POOL,
    Math.max(ENGINE_POOL.max, Math.ceil(runs / RUNS_PER_CONNECTION))
  )
}

export type ApplicationKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<unknown>
  destroy?: () => Promise<void>
  client?: {
    config?: {
      connection?: string | Record<string, unknown>
      searchPath?: string | string[]
    }
  }
}

export type EngineKnex = ReturnType<typeof ModulesSdkUtils.createPgConnection>

/**
 * A pool for the workflow engine, separate from the application's. Returns
 * undefined when there is no database configuration to copy, and the caller
 * keeps using the shared connection.
 */
export function createEngineKnex(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
): EngineKnex | undefined {
  const database = engineDatabase(configModule, shared)
  if (!database) {
    return undefined
  }
  const connection = database.driverOptions.connection as
    Record<string, unknown> | undefined
  const connectTimeoutMs =
    database.driverOptions.connectionTimeoutMillis ??
    connection?.connectionTimeoutMillis ??
    DEFAULT_CONNECT_TIMEOUT_MS
  return ModulesSdkUtils.createPgConnection({
    clientUrl: database.clientUrl,
    schema: database.schema,
    driverOptions: database.driverOptions,
    pool: {
      ...ENGINE_POOL,
      acquireTimeoutMillis: ACQUIRE_WAIT_MS + Number(connectTimeoutMs),
      ...pool,
    },
  })
}

/**
 * The Redis notifier's channel prefix, the same for every instance of an
 * application and different between applications that share a Redis: it
 * names the database the application uses, without credentials.
 */
export function notifierChannel(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined
): string | undefined {
  const database = engineDatabase(configModule, shared)
  const connection = shared?.client?.config?.connection
  const record =
    connection && typeof connection === "object" ? connection : undefined
  let place: string | undefined
  if (database?.clientUrl) {
    try {
      const url = new URL(database.clientUrl)
      place = `${url.hostname}:${url.port}${url.pathname}`
    } catch {
      place = undefined
    }
  } else if (record?.host || record?.database) {
    place = `${record.host ?? ""}:${record.port ?? ""}/${record.database ?? ""}`
  }
  if (!place) {
    return undefined
  }
  const hash = createHash("sha256")
    .update(`${place}#${database?.schema ?? "public"}`)
    .digest("hex")
    .slice(0, 12)
  return `workflow_engine:${hash}`
}

function engineDatabase(
  configModule: ConfigModule | undefined,
  shared: ApplicationKnex | undefined
):
  | {
      clientUrl?: string
      schema: string
      driverOptions: Record<string, unknown>
    }
  | undefined {
  const project = configModule?.projectConfig
  const projectUrl = stripSslMode(project?.databaseUrl)
  if (projectUrl) {
    return {
      clientUrl: projectUrl,
      schema: project?.databaseSchema || "public",
      driverOptions: driverOptionsFrom(project?.databaseDriverOptions),
    }
  }

  const connection = shared?.client?.config?.connection
  if (!connection) {
    return undefined
  }
  const record = typeof connection === "string" ? undefined : connection
  return {
    clientUrl: stripSslMode(
      typeof connection === "string"
        ? connection
        : stringValue(record?.connectionString)
    ),
    schema: schemaOf(shared) || project?.databaseSchema || "public",
    driverOptions: {
      ...driverOptionsFrom(project?.databaseDriverOptions),
      ...driverOptionsFromConnection(record),
    },
  }
}

function driverOptionsFrom(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {}
  }
  const options = { ...(value as Record<string, unknown>) }
  delete options.pool
  return options
}

function driverOptionsFromConnection(
  connection: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!connection) {
    return {}
  }
  const options: Record<string, unknown> = {}
  if (connection.ssl !== undefined) {
    options.ssl = connection.ssl
    options.connection = { ssl: connection.ssl }
  }
  if (typeof connection.password === "function") {
    options.dynamicPassword = connection.password
  }
  if (typeof connection.expirationChecker === "function") {
    options.expirationChecker = connection.expirationChecker
  }
  for (const key of [
    "idle_in_transaction_session_timeout",
    "connectionTimeoutMillis",
    "keepAlive",
    "keepAliveInitialDelayMillis",
  ]) {
    if (connection[key] !== undefined) {
      options[key] = connection[key]
    }
  }
  return options
}

function schemaOf(shared: ApplicationKnex | undefined): string | undefined {
  const searchPath = shared?.client?.config?.searchPath
  if (typeof searchPath === "string" && searchPath) {
    return searchPath
  }
  if (Array.isArray(searchPath) && typeof searchPath[0] === "string") {
    return searchPath[0]
  }
  return undefined
}

function stripSslMode(url: string | undefined): string | undefined {
  return ModulesSdkUtils.stripSslMode(url) || undefined
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined
}
