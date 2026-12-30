import { createHash } from "crypto"
import { acquireShared, SharedHandle } from "../distributed-dispatcher/shared"
import {
  createPgConnection,
  pgConnectionOptionsSymbol,
} from "./create-pg-connection"
import { stripSslMode } from "./load-module-database-config"

/**
 * The parts of a Medusa project config a dispatcher pool is opened from.
 */
export interface DispatcherDatabaseConfig {
  projectConfig?: {
    databaseUrl?: string
    databaseSchema?: string
    databaseDriverOptions?: unknown
  }
}

/**
 * A database named directly, in place of a project config, such as a
 * module's own database.
 */
export interface DispatcherDatabase {
  clientUrl: string
  schema?: string
  driverOptions?: unknown
}

export type DispatcherKnex = ReturnType<typeof createPgConnection>

/**
 * `min: 0` opens nothing until a statement needs a connection.
 */
const DISPATCHER_POOL = {
  min: 0,
  max: 2,
  idleTimeoutMillis: 30_000,
}

/**
 * How long a statement waits for a busy pool, so it fails and the next one
 * retries instead of queueing. The pool's acquire timeout also covers opening
 * a connection, so the connect timeout is added to it.
 */
const ACQUIRE_WAIT_MS = 2_000
// The connect timeout `createPgConnection` uses when none is configured.
const DEFAULT_CONNECT_TIMEOUT_MS = 5_000

type Database = {
  clientUrl?: string
  schema: string
  driverOptions: Record<string, unknown>
}

/**
 * A pool separate from the application's, on the same database. Its settings
 * come from the project config's database URL, or else from `shared` when
 * `createPgConnection` opened it. Returns undefined otherwise, and the caller
 * keeps using the shared connection.
 */
export function createDispatcherPool(
  config: DispatcherDatabaseConfig | undefined,
  shared: object | undefined,
  pool: { max?: number } = {}
): DispatcherKnex | undefined {
  const database = dispatcherDatabase(config, shared)
  return database ? openPool(database, pool) : undefined
}

/**
 * The dispatcher pool of a database, shared by every consumer in this process
 * that connects to it with the same URL, schema and driver options, whatever
 * its channel prefix. The pool grows to the largest `max` asked for. A
 * database without a URL to name it, or with a function among its driver
 * options (such as `dynamicPassword`), gets a pool of its own.
 * `database`, when given, wins over `config` and `shared`.
 */
export function acquireDispatcherPool(
  config: DispatcherDatabaseConfig | undefined,
  shared: object | undefined,
  options: { max?: number; database?: DispatcherDatabase } = {}
): SharedHandle<DispatcherKnex | undefined> {
  const database = options.database
    ? databaseFrom(options.database)
    : dispatcherDatabase(config, shared)
  if (!database) {
    return { value: undefined, release: async () => {} }
  }
  const pool = { max: options.max }
  const key = poolKey(database)
  if (!key) {
    const knex = openPool(database, pool)
    let released = false
    return {
      value: knex,
      async release() {
        if (!released) {
          released = true
          await knex.destroy()
        }
      },
    }
  }
  const handle = acquireShared(
    key,
    () => ({ knex: openPool(database, pool), max: poolMax(pool) }),
    ({ knex }) => knex.destroy()
  )
  const requested = poolMax(pool)
  if (requested > handle.value.max) {
    // tarn reads `max` whenever it decides to open a connection.
    handle.value.max = requested
    handle.value.knex.client.pool.max = requested
  }
  return { value: handle.value.knex, release: handle.release }
}

/**
 * A notifier channel prefix, the same for every instance of an application
 * and different between applications that share a Redis: it names the
 * database the application uses, without credentials.
 */
export function databaseChannel(
  prefix: string,
  config: DispatcherDatabaseConfig | undefined,
  shared: object | undefined
): string | undefined {
  const database = dispatcherDatabase(config, shared)
  return database ? channelOf(prefix, database) : undefined
}

function channelOf(prefix: string, database: Database) {
  if (!database.clientUrl) {
    return undefined
  }
  let place: string
  try {
    const url = new URL(database.clientUrl)
    place = `${url.hostname}:${url.port}${url.pathname}`
  } catch {
    return undefined
  }
  const hash = createHash("sha256")
    .update(`${place}#${database.schema}`)
    .digest("hex")
    .slice(0, 12)
  return `${prefix}:${hash}`
}

/**
 * Undefined when the pool must not be shared. Unlike the channel name, it
 * includes the credentials, and never leaves the process.
 */
function poolKey(database: Database) {
  if (!database.clientUrl) {
    return undefined
  }
  let shareable = true
  const driverOptions = JSON.stringify(database.driverOptions, (_, value) => {
    // Functions can't be compared, so the options holding one can't be told
    // apart from another caller's.
    if (typeof value === "function") {
      shareable = false
    }
    return value
  })
  if (!shareable) {
    return undefined
  }
  const identity = JSON.stringify([
    database.clientUrl,
    database.schema,
    driverOptions,
  ])
  return `dispatcher-pool:${createHash("sha256").update(identity).digest("hex")}`
}

function poolMax(pool: { max?: number }) {
  return pool.max ?? DISPATCHER_POOL.max
}

function openPool(database: Database, pool: { max?: number }) {
  const connection = database.driverOptions.connection as
    Record<string, unknown> | undefined
  const connectTimeoutMs =
    database.driverOptions.connectionTimeoutMillis ??
    connection?.connectionTimeoutMillis ??
    DEFAULT_CONNECT_TIMEOUT_MS
  return createPgConnection({
    clientUrl: database.clientUrl,
    schema: database.schema,
    driverOptions: database.driverOptions as never,
    pool: {
      ...DISPATCHER_POOL,
      acquireTimeoutMillis: ACQUIRE_WAIT_MS + Number(connectTimeoutMs),
      ...(pool.max === undefined ? {} : { max: pool.max }),
    },
  })
}

function dispatcherDatabase(
  config: DispatcherDatabaseConfig | undefined,
  shared: object | undefined
): Database | undefined {
  const project = config?.projectConfig
  const projectUrl = stripSslMode(project?.databaseUrl) || undefined
  if (projectUrl) {
    return {
      clientUrl: projectUrl,
      schema: project?.databaseSchema || "public",
      driverOptions: driverOptionsFrom(project?.databaseDriverOptions),
    }
  }
  const opened = (shared as Record<symbol, unknown> | undefined)?.[
    pgConnectionOptionsSymbol
  ] as
    { clientUrl?: string; schema?: string; driverOptions?: unknown } | undefined
  return opened ? databaseFrom(opened) : undefined
}

function databaseFrom(database: {
  clientUrl?: string
  schema?: string
  driverOptions?: unknown
}): Database {
  return {
    clientUrl: stripSslMode(database.clientUrl) || undefined,
    schema: database.schema || "public",
    driverOptions: driverOptionsFrom(database.driverOptions),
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
