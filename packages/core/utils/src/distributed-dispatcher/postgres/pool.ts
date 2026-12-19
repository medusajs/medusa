import { createHash } from "crypto"
import { acquireShared, SharedHandle } from "../shared"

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
 * The application's knex instance, of which only the connection settings
 * are read.
 */
export type ApplicationKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<unknown>
  destroy?: () => Promise<void>
  client?: {
    config?: {
      connection?: string | Record<string, unknown>
    }
  }
}

export interface DispatcherPoolSettings {
  clientUrl?: string
  schema: string
  driverOptions: Record<string, unknown>
  pool: Record<string, unknown>
}

/**
 * What the caller brings from Medusa: opening a knex pool
 * (`ModulesSdkUtils.createPgConnection`) and dropping `sslmode` from a URL
 * (`ModulesSdkUtils.stripSslMode`).
 */
export interface DispatcherPoolDriver<Knex> {
  createPgConnection(settings: DispatcherPoolSettings): Knex
  stripSslMode(url: string | undefined): string | undefined
}

/**
 * A dedicated pool: `min: 0` opens nothing until a connection is needed, and
 * the acquire timeout is far inside a 30s lease, so a busy pool fails the
 * statement and the next one retries.
 */
const DISPATCHER_POOL = {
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
// `pgConnectionOptionsSymbol` in `ModulesSdkUtils`, not imported so this
// folder loads nothing else from utils.
const PG_CONNECTION_OPTIONS = Symbol.for("medusa:pgConnectionOptions")
// The connect timeout `createPgConnection` uses when none is configured.
const DEFAULT_CONNECT_TIMEOUT_MS = 5_000

/**
 * A pool separate from the application's, on the same database. Returns
 * undefined when there is no database configuration to copy, and the caller
 * keeps using the shared connection.
 */
export function createDispatcherPool<Knex>(
  driver: DispatcherPoolDriver<Knex>,
  config: DispatcherDatabaseConfig | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
): Knex | undefined {
  const database = dispatcherDatabase(driver, config, shared)
  if (!database) {
    return undefined
  }
  const connection = database.driverOptions.connection as
    Record<string, unknown> | undefined
  const connectTimeoutMs =
    database.driverOptions.connectionTimeoutMillis ??
    connection?.connectionTimeoutMillis ??
    DEFAULT_CONNECT_TIMEOUT_MS
  return driver.createPgConnection({
    clientUrl: database.clientUrl,
    schema: database.schema,
    driverOptions: database.driverOptions,
    pool: {
      ...DISPATCHER_POOL,
      acquireTimeoutMillis: ACQUIRE_WAIT_MS + Number(connectTimeoutMs),
      ...pool,
    },
  })
}

/**
 * The dispatcher pool of a database, shared by every consumer in this process
 * that runs on it, such as the workflow engine and the event bus: they are
 * keyed by the database, whatever their channel. The first caller's `pool`
 * settings apply to everyone. The value is undefined when there is no
 * database configuration to copy, and the caller keeps using the shared
 * connection.
 */
export function acquireDispatcherPool<Knex extends { destroy?: () => unknown }>(
  driver: DispatcherPoolDriver<Knex>,
  config: DispatcherDatabaseConfig | undefined,
  shared: ApplicationKnex | undefined,
  pool: { max?: number } = {}
): SharedHandle<Knex | undefined> {
  const database = databaseChannel(driver, "dispatcher-pool", config, shared)
  const create = () => createDispatcherPool(driver, config, shared, pool)
  const close = async (knex: Knex | undefined) => {
    await knex?.destroy?.()
  }
  if (!database) {
    // Nothing names the database, so the pool is not shared.
    const knex = create()
    let released = false
    return {
      value: knex,
      async release() {
        if (!released) {
          released = true
          await close(knex)
        }
      },
    }
  }
  return acquireShared(database, create, close)
}

/**
 * A notifier channel prefix, the same for every instance of an application
 * and different between applications that share a Redis: it names the
 * database the application uses, without credentials.
 */
export function databaseChannel(
  driver: Pick<DispatcherPoolDriver<unknown>, "stripSslMode">,
  prefix: string,
  config: DispatcherDatabaseConfig | undefined,
  shared: ApplicationKnex | undefined
): string | undefined {
  const database = dispatcherDatabase(driver, config, shared)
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
  return `${prefix}:${hash}`
}

function dispatcherDatabase(
  driver: Pick<DispatcherPoolDriver<unknown>, "stripSslMode">,
  config: DispatcherDatabaseConfig | undefined,
  shared: ApplicationKnex | undefined
):
  | {
      clientUrl?: string
      schema: string
      driverOptions: Record<string, unknown>
    }
  | undefined {
  const stripSslMode = (url: string | undefined) =>
    driver.stripSslMode(url) || undefined
  const project = config?.projectConfig
  const projectUrl = stripSslMode(project?.databaseUrl)
  if (projectUrl) {
    return {
      clientUrl: projectUrl,
      schema: project?.databaseSchema || "public",
      driverOptions: driverOptionsFrom(project?.databaseDriverOptions),
    }
  }

  // A connection opened by `createPgConnection` (`ModulesSdkUtils`) keeps
  // its options, so the pool gets the same settings, credentials included.
  const opened = (shared as Record<symbol, unknown> | undefined)?.[
    PG_CONNECTION_OPTIONS
  ] as
    { clientUrl?: string; schema?: string; driverOptions?: unknown } | undefined
  if (!opened) {
    return undefined
  }
  return {
    clientUrl: stripSslMode(opened.clientUrl),
    schema: opened.schema || "public",
    driverOptions: driverOptionsFrom(opened.driverOptions),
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
