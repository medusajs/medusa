import { ChildProcess, fork } from "node:child_process"
import { writeFileSync } from "node:fs"
import path from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { parseArgs } from "node:util"
import {
  BenchEventData,
  connect,
  DeliveryReport,
  EVENT_NAME,
  loadService,
  migrate,
  quietLogger,
  summarize,
  WorkerConfig,
} from "./common"

const USAGE = `Drives @medusajs/event-bus-postgres at a fixed rate and reports emit
latency, delivery lag, table size and dead tuples over time.

Usage: node -r ts-node/register/transpile-only bench.ts --database-url <url> [options]

  --database-url <url>         The application's database. Required.
  --events-database-url <url>  Store events in this database instead (separate-database mode).
  --scenario <name>            baseline (unordered) or hot-key (every event on one ordering key).
                               Default: baseline.
  --ordering-keys <n>          Spread events over n ordering keys; overrides the scenario. 0 = unordered.
  --rate <n>                   Events emitted per second. Default: 750.
  --duration <s>               Seconds of emitting. Default: 60.
  --drain-timeout <s>          Seconds to wait for the backlog after emitting stops. Default: 120.
  --workers <n>                Dispatching instances, one process each. Default: 2.
  --concurrency <n>            The provider's concurrency per worker. Default: 10.
  --poll-interval-ms <n>       The provider's pollIntervalMs. Default: 1000.
  --redis-url <url>            Wake workers through Redis (the provider's notifier option).
  --subscribers <n>            Subscribers per event. Default: 2.
  --subscriber-ms <n>          How long each subscriber takes. Default: 5.
  --batch <n>                  Events per emit call. Default: 1.
  --emit-pool <n>              Connections of the emitting instance. Default: 10.
  --max-in-flight <n>          Emit calls in progress at most. Default: 500.
  --sample-ms <n>              Reporting interval. Default: 5000.
  --probe-sql <sql>            Query timed on the application's database as a stand-in for
                               storefront traffic. Default: SELECT 1.
  --probe-interval-ms <n>      How often the probe runs. Default: 50.
  --out <file>                 Write the samples and summary as JSON.
  --reset                      Delete rows left by an earlier run instead of refusing to start.
`

const { values: args } = parseArgs({
  options: {
    "database-url": { type: "string" },
    "events-database-url": { type: "string" },
    scenario: { type: "string", default: "baseline" },
    "ordering-keys": { type: "string" },
    rate: { type: "string", default: "750" },
    duration: { type: "string", default: "60" },
    "drain-timeout": { type: "string", default: "120" },
    workers: { type: "string", default: "2" },
    concurrency: { type: "string", default: "10" },
    "poll-interval-ms": { type: "string", default: "1000" },
    "redis-url": { type: "string" },
    subscribers: { type: "string", default: "2" },
    "subscriber-ms": { type: "string", default: "5" },
    batch: { type: "string", default: "1" },
    "emit-pool": { type: "string", default: "10" },
    "max-in-flight": { type: "string", default: "500" },
    "sample-ms": { type: "string", default: "5000" },
    "probe-sql": { type: "string", default: "SELECT 1" },
    "probe-interval-ms": { type: "string", default: "50" },
    out: { type: "string" },
    reset: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
})

if (args.help || !args["database-url"]) {
  console.log(USAGE)
  process.exit(args.help ? 0 : 1)
}

const int = (name: keyof typeof args) => {
  const value = Number(args[name])
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`--${name} must be a non-negative number`)
  }
  return value
}

const appUrl = args["database-url"]!
const eventsUrl = args["events-database-url"] ?? appUrl
const separate = eventsUrl !== appUrl
if (!["baseline", "hot-key"].includes(args.scenario!)) {
  throw new Error(`Unknown scenario ${args.scenario}`)
}
const orderingKeys =
  args["ordering-keys"] !== undefined
    ? int("ordering-keys")
    : args.scenario === "hot-key"
      ? 1
      : 0

const settings = {
  scenario: args.scenario!,
  mode: separate ? "separate database" : "same database",
  rate: int("rate"),
  durationS: int("duration"),
  drainTimeoutS: int("drain-timeout"),
  workers: Math.max(1, int("workers")),
  concurrency: Math.max(1, int("concurrency")),
  pollIntervalMs: int("poll-interval-ms"),
  notifier: args["redis-url"] ? "redis" : "none",
  orderingKeys,
  subscribers: Math.max(1, int("subscribers")),
  subscriberMs: int("subscriber-ms"),
  batch: Math.max(1, int("batch")),
  emitPool: Math.max(1, int("emit-pool")),
  maxInFlight: Math.max(1, int("max-in-flight")),
  sampleMs: Math.max(250, int("sample-ms")),
  probeSql: args["probe-sql"]!,
  probeIntervalMs: Math.max(1, int("probe-interval-ms")),
}

type TableStats = {
  total_bytes: number
  live_tuples: number
  dead_tuples: number
  autovacuums: number
  backlog: number
}

// The backlog matches the partial indexes on these statuses, so it's counted
// from indexes rather than the whole table.
const TABLE_STATS = `SELECT pg_total_relation_size(c.oid)::bigint AS total_bytes,
       s.n_live_tup::bigint AS live_tuples,
       s.n_dead_tup::bigint AS dead_tuples,
       s.autovacuum_count::bigint AS autovacuums,
       (SELECT count(*) FROM event_bus_message
         WHERE status IN ('pending', 'queued')
           AND deleted_at IS NULL)::bigint AS backlog
  FROM pg_class c
  JOIN pg_stat_user_tables s ON s.relid = c.oid
 WHERE c.oid = 'event_bus_message'::regclass`

// What the run left in the table, per event, to tell lost events from ones
// still undelivered or kept as dead letters.
const REMAINING = `SELECT (data->>'seq')::int AS seq, status
  FROM event_bus_message
 WHERE event_name = ?`

async function main() {
  console.log(`Settings: ${JSON.stringify(settings)}`)

  const eventsKnex = connect(eventsUrl, 2)
  const appKnex = separate ? connect(appUrl, 1) : eventsKnex

  // Dispatchers here claim every due row, whatever its event: delivering
  // another app's events without their subscribers would delete them.
  // Checked before migrating, so a wrong database is left untouched.
  const {
    rows: [{ exists }],
  } = await eventsKnex.raw(
    `SELECT to_regclass('event_bus_message') IS NOT NULL AS exists`
  )
  const { rows: existing } = exists
    ? await eventsKnex.raw(
        `SELECT event_name = ? AS ours, count(*)::int AS count
           FROM event_bus_message GROUP BY 1`,
        [EVENT_NAME]
      )
    : { rows: [] }
  const foreign = existing.find((row: any) => !row.ours)?.count ?? 0
  const leftover = existing.find((row: any) => row.ours)?.count ?? 0
  if (foreign) {
    throw new Error(
      `event_bus_message holds ${foreign} rows of other events. Run the benchmark against a database no app uses.`
    )
  }
  await migrate(eventsUrl)
  if (leftover) {
    if (!args.reset) {
      throw new Error(
        `event_bus_message holds ${leftover} rows of an earlier run. Pass --reset to delete them.`
      )
    }
    await eventsKnex.raw(`DELETE FROM event_bus_message WHERE event_name = ?`, [
      EVENT_NAME,
    ])
  }
  await eventsKnex.raw(`ANALYZE event_bus_message`)

  const workerConfig: WorkerConfig = {
    databaseUrl: eventsUrl,
    concurrency: settings.concurrency,
    pollIntervalMs: settings.pollIntervalMs,
    subscribers: settings.subscribers,
    subscriberMs: settings.subscriberMs,
    redisUrl: args["redis-url"],
  }

  const expected = Math.ceil(settings.rate * settings.durationS) + 1024
  const deliveredCount = new Uint16Array(expected)
  let delivered = 0
  let duplicates = 0
  let intervalLags: number[] = []
  let intervalDelivered = 0
  const allLags: number[] = []
  const allDueLags: number[] = []

  const workers: ChildProcess[] = []
  let stopping = false
  const workerPath = path.join(__dirname, "worker.ts")
  await Promise.all(
    Array.from({ length: settings.workers }, () => {
      const child = fork(workerPath, [], {
        execArgv: ["-r", "ts-node/register/transpile-only"],
        env: {
          ...process.env,
          BENCH_WORKER_CONFIG: JSON.stringify(workerConfig),
        },
      })
      workers.push(child)
      child.on("message", (message: DeliveryReport | { type: string }) => {
        if (message.type !== "deliveries") {
          return
        }
        const report = message as DeliveryReport
        for (let i = 0; i < report.seqs.length; i++) {
          const seq = report.seqs[i]
          if (deliveredCount[seq]++ === 0) {
            delivered++
          } else {
            duplicates++
          }
          intervalLags.push(report.lags[i])
          allLags.push(report.lags[i])
          allDueLags.push(report.dueLags[i])
        }
        intervalDelivered += report.seqs.length
      })
      child.on("exit", (code) => {
        if (code && !stopping) {
          console.error(`A worker exited with code ${code}`)
          process.exit(1)
        }
      })
      return new Promise<void>((resolve) =>
        child.on("message", (message: { type: string }) => {
          if (message.type === "ready") {
            resolve()
          }
        })
      )
    })
  )

  const Service = loadService()
  const emitKnex = connect(eventsUrl, settings.emitPool)
  const emitter = new Service(
    { logger: quietLogger, eventBusPostgresConnection: emitKnex },
    {
      pollIntervalMs: settings.pollIntervalMs,
      ...(args["redis-url"]
        ? { notifier: { type: "redis", url: args["redis-url"] } }
        : {}),
    },
    { worker_mode: "server" }
  )
  // A server instance only queues; it needs a subscriber for its emits to be
  // stored, as an app's server instances load the same subscribers.
  emitter.subscribe(EVENT_NAME, async () => {}, {
    subscriberId: "event-bus-bench-emitter",
  })
  await emitter.__hooks.onApplicationStart()

  // The storefront stand-in, on the application's database.
  const probeKnex = connect(appUrl, 1)
  let intervalProbe: number[] = []
  const allProbe: number[] = []
  let probing = true
  const probeLoop = (async () => {
    while (probing) {
      const startedAt = performance.now()
      await probeKnex.raw(settings.probeSql)
      const ms = performance.now() - startedAt
      intervalProbe.push(ms)
      allProbe.push(ms)
      await sleep(settings.probeIntervalMs)
    }
  })()

  let emitted = 0
  let emitErrors = 0
  const failedSeqs = new Uint8Array(expected)
  let inFlight = 0
  let intervalEmitted = 0
  let intervalEmitLatency: number[] = []
  const allEmitLatency: number[] = []
  // From when each emit was due to when it returned.
  const allDueEmitLatency: number[] = []
  let maxBehindMs = 0

  const samples: Record<string, unknown>[] = []
  const startedAt = Date.now()
  let sampledAt = startedAt
  let phase = "emit"

  const header = [
    "t(s)".padStart(6),
    "phase".padEnd(5),
    "emit/s".padStart(7),
    "dlvr/s".padStart(7),
    "emit p50/p95/p99 ms".padStart(20),
    "lag p50/p95/p99 ms".padStart(22),
    "backlog".padStart(8),
    "table MB".padStart(9),
    "live".padStart(8),
    "dead".padStart(8),
    "autovac".padStart(7),
    "probe p95".padStart(9),
  ].join(" ")
  console.log(header)

  const fmt = (n: number) => (Number.isNaN(n) ? "-" : n.toFixed(n < 10 ? 1 : 0))
  const sample = async () => {
    const now = Date.now()
    const seconds = (now - sampledAt) / 1000
    sampledAt = now
    const { rows } = await eventsKnex.raw(TABLE_STATS)
    const table: TableStats = Object.fromEntries(
      Object.entries(rows[0]).map(([key, value]) => [key, Number(value)])
    ) as TableStats
    const emit = summarize(intervalEmitLatency)
    const lag = summarize(intervalLags)
    const probe = summarize(intervalProbe)
    const point = {
      t: (now - startedAt) / 1000,
      phase,
      emitted_per_s: intervalEmitted / seconds,
      delivered_per_s: intervalDelivered / seconds,
      emit_latency_ms: emit,
      delivery_lag_ms: lag,
      probe_ms: probe,
      ...table,
    }
    samples.push(point)
    intervalEmitted = 0
    intervalDelivered = 0
    intervalEmitLatency = []
    intervalLags = []
    intervalProbe = []
    console.log(
      [
        point.t.toFixed(0).padStart(6),
        phase.padEnd(5),
        point.emitted_per_s.toFixed(0).padStart(7),
        point.delivered_per_s.toFixed(0).padStart(7),
        `${fmt(emit.p50)}/${fmt(emit.p95)}/${fmt(emit.p99)}`.padStart(20),
        `${fmt(lag.p50)}/${fmt(lag.p95)}/${fmt(lag.p99)}`.padStart(22),
        String(table.backlog).padStart(8),
        (table.total_bytes / 1024 / 1024).toFixed(1).padStart(9),
        String(table.live_tuples).padStart(8),
        String(table.dead_tuples).padStart(8),
        String(table.autovacuums).padStart(7),
        fmt(probe.p95).padStart(9),
      ].join(" ")
    )
  }
  let sampling = Promise.resolve()
  const sampler = setInterval(() => {
    sampling = sampling.then(sample).catch((error) => console.error(error))
  }, settings.sampleMs)

  // When the emit loop first counts the event as due.
  const dueAt = (seq: number) => startedAt + ((seq + 1) * 1000) / settings.rate

  const emitBatch = (first: number, count: number) => {
    const emittedAt = Date.now()
    const messages = Array.from({ length: count }, (_, i) => ({
      name: EVENT_NAME,
      data: {
        seq: first + i,
        emitted_at: emittedAt,
        due_at: dueAt(first + i),
      } satisfies BenchEventData,
      options: orderingKeys
        ? { orderingKey: `bench-key-${(first + i) % orderingKeys}` }
        : undefined,
    }))
    // The batch is issued once its last event is due.
    const batchDueAt = dueAt(first + count - 1)
    maxBehindMs = Math.max(maxBehindMs, emittedAt - batchDueAt)
    inFlight++
    const callStartedAt = performance.now()
    emitter
      .emit(messages)
      .then(() => {
        const ms = performance.now() - callStartedAt
        intervalEmitLatency.push(ms)
        allEmitLatency.push(ms)
        allDueEmitLatency.push(Date.now() - batchDueAt)
      })
      .catch((error: Error) => {
        emitErrors += count
        failedSeqs.fill(1, first, first + count)
        if (emitErrors <= 5) {
          console.error(`Emit failed: ${error.message}`)
        }
      })
      .finally(() => {
        inFlight--
      })
  }

  const emitUntil = startedAt + settings.durationS * 1000
  let throttled = 0
  while (Date.now() < emitUntil) {
    const due = Math.min(
      expected - 1024,
      Math.floor((settings.rate * (Date.now() - startedAt)) / 1000)
    )
    while (emitted < due) {
      if (inFlight >= settings.maxInFlight) {
        throttled++
        break
      }
      const count = Math.min(settings.batch, due - emitted)
      emitBatch(emitted, count)
      emitted += count
      intervalEmitted += count
    }
    await sleep(2)
  }
  while (inFlight > 0) {
    await sleep(10)
  }
  const emittedOk = emitted - emitErrors

  phase = "drain"
  const drainUntil = Date.now() + settings.drainTimeoutS * 1000
  while (delivered < emittedOk && Date.now() < drainUntil) {
    await sleep(100)
  }
  const drainedInS = (Date.now() - emitUntil) / 1000

  clearInterval(sampler)
  await sampling
  await sample()

  stopping = true
  await Promise.all(
    workers.map(
      (child) =>
        new Promise<void>((resolve) => {
          child.on("exit", () => resolve())
          child.send({ type: "stop" })
        })
    )
  )
  probing = false
  await probeLoop
  await emitter.__hooks.onApplicationShutdown()

  const { rows: remaining } = await eventsKnex.raw(REMAINING, [EVENT_NAME])
  const stored = new Uint8Array(expected)
  let leftRows = 0
  let deadRows = 0
  for (const row of remaining as { seq: number; status: string }[]) {
    stored[row.seq] = 1
    if (row.status === "dead") {
      deadRows++
    } else {
      leftRows++
    }
  }
  let lost = 0
  for (let seq = 0; seq < emitted; seq++) {
    if (!failedSeqs[seq] && !deliveredCount[seq] && !stored[seq]) {
      lost++
    }
  }
  await eventsKnex.raw(`DELETE FROM event_bus_message WHERE event_name = ?`, [
    EVENT_NAME,
  ])

  const tableSamples = samples as unknown as TableStats[]
  const summary = {
    settings,
    emitted: emittedOk,
    emit_errors: emitErrors,
    achieved_rate: emitted / settings.durationS,
    // Emit loop turns that hit --max-in-flight and issued nothing more.
    emitter_throttled_turns: throttled,
    // How far behind its schedule the emitter issued an emit, at worst.
    emitter_max_behind_ms: maxBehindMs,
    delivered,
    // Emitted, never delivered, and no longer in the table.
    lost,
    // Still undelivered when the drain timed out, deleted by the cleanup.
    undelivered_at_end: leftRows,
    // Kept as dead letters, deleted by the cleanup.
    dead_letters: deadRows,
    duplicates,
    drained_in_s: delivered >= emittedOk ? drainedInS : null,
    emit_latency_ms: summarize(allEmitLatency),
    emit_latency_from_due_ms: summarize(allDueEmitLatency),
    delivery_lag_ms: summarize(allLags),
    delivery_lag_from_due_ms: summarize(allDueLags),
    probe_ms: summarize(allProbe),
    max_table_mb:
      Math.max(...tableSamples.map((s) => s.total_bytes)) / 1024 / 1024,
    max_dead_tuples: Math.max(...tableSamples.map((s) => s.dead_tuples)),
    max_backlog: Math.max(...tableSamples.map((s) => s.backlog)),
  }

  console.log("\nSummary")
  console.log(JSON.stringify(summary, null, 2))
  if (args.out) {
    writeFileSync(args.out, JSON.stringify({ summary, samples }, null, 2))
    console.log(`Wrote ${args.out}`)
  }

  await Promise.all([
    eventsKnex.destroy(),
    emitKnex.destroy(),
    probeKnex.destroy(),
    separate ? appKnex.destroy() : undefined,
  ])
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
