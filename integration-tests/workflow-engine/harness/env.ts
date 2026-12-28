import path from "path"

/**
 * Where the suite finds Postgres and Redis. The defaults match a local
 * Postgres with a passwordless `postgres` user and Redis on its default port;
 * CI sets `DB_USERNAME`, `DB_PASSWORD` and the service ports.
 */
export const DB = {
  host: process.env.DB_HOST ?? "localhost",
  port: Number(process.env.DB_PORT ?? 5432),
  user: process.env.DB_USERNAME ?? "postgres",
  password: process.env.DB_PASSWORD ?? "",
}

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379"

export function databaseUrl(
  database: string,
  target: { host: string; port: number } = DB,
  applicationName?: string
) {
  const auth = `${encodeURIComponent(DB.user)}${
    DB.password ? `:${encodeURIComponent(DB.password)}` : ""
  }`
  const query = applicationName
    ? `?application_name=${encodeURIComponent(applicationName)}`
    : ""
  return `postgres://${auth}@${target.host}:${target.port}/${database}${query}`
}

/**
 * Engine timings the nodes run with: compressed, so a lease expires in about
 * a second and a scenario takes seconds, not minutes. Kept proportional to the
 * module's defaults (5s heartbeat, 30s lease, 10s reaper).
 */
export const TIMINGS = {
  heartbeatIntervalMs: 200,
  leaseTtlMs: 1_200,
  reaperIntervalMs: 250,
  pollIntervalMs: 150,
  shutdownGraceMs: 2_000,
}

/**
 * Where failing tests leave the journal, engine tables and node logs.
 */
export const ARTIFACTS_DIR =
  process.env.E2E_ARTIFACTS_DIR ?? path.join(__dirname, "..", ".artifacts")

/**
 * Prints node logs to the test output as they come, besides the log files.
 */
export const VERBOSE = !!process.env.E2E_VERBOSE
