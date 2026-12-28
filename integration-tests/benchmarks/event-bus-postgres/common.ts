import { Modules, ModulesSdkUtils } from "@medusajs/framework/utils"
import path from "node:path"

export const EVENT_NAME = "event_bus_bench.event"
export const SUBSCRIBER_ID_PREFIX = "event-bus-bench-"

export type WorkerConfig = {
  databaseUrl: string
  concurrency: number
  pollIntervalMs: number
  subscribers: number
  subscriberMs: number
  redisUrl?: string
}

export type DeliveryReport = {
  type: "deliveries"
  // Milliseconds from the emit call to the first subscriber starting.
  lags: number[]
  // The same from when the event was due, which counts the time an emitter
  // that fell behind took to issue it.
  dueLags: number[]
  seqs: number[]
}

export type BenchEventData = {
  seq: number
  emitted_at: number
  due_at: number
}

export const quietLogger = {
  info: () => {},
  debug: () => {},
  log: () => {},
  warn: (...args: unknown[]) => console.warn("[event bus]", ...args),
  error: (...args: unknown[]) => console.error("[event bus]", ...args),
} as any

export function connect(url: string, max = 10) {
  return ModulesSdkUtils.createPgConnection({
    clientUrl: url,
    schema: "public",
    pool: { min: 0, max },
  } as any)
}

const packageRoot = path.dirname(
  require.resolve("@medusajs/event-bus-postgres/package.json")
)

/**
 * The built provider. The benchmark drives instances of the service the way
 * the provider's integration tests do, one per process.
 */
export function loadService(): any {
  return require(path.join(packageRoot, "dist/services/event-bus-postgres"))
    .default
}

/**
 * Runs the provider's migrations on the database, as `db:migrate` does.
 */
export async function migrate(url: string) {
  await ModulesSdkUtils.buildMigrationScript({
    moduleName: Modules.EVENT_BUS,
    pathToMigrations: path.join(packageRoot, "dist/migrations"),
  })({
    options: { database: { clientUrl: url } },
    logger: quietLogger,
  } as any)
}

export function percentile(sorted: number[], p: number) {
  if (!sorted.length) {
    return NaN
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  )
  return sorted[index]
}

export function summarize(values: number[]) {
  const sorted = Float64Array.from(values).sort() as unknown as number[]
  return {
    count: values.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.length ? sorted[sorted.length - 1] : NaN,
  }
}
