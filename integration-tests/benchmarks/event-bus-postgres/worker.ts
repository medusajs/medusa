import { setTimeout as sleep } from "node:timers/promises"
import {
  connect,
  BenchEventData,
  DeliveryReport,
  EVENT_NAME,
  loadService,
  quietLogger,
  SUBSCRIBER_ID_PREFIX,
  WorkerConfig,
} from "./common"

/**
 * One dispatching instance (`worker` mode), in a process of its own so that
 * instances don't share an event loop. Reports deliveries to the parent.
 */
async function main() {
  const config: WorkerConfig = JSON.parse(process.env.BENCH_WORKER_CONFIG!)
  const knex = connect(config.databaseUrl, 2)
  const Service = loadService()
  const bus = new Service(
    { logger: quietLogger, eventBusPostgresConnection: knex },
    {
      concurrency: config.concurrency,
      pollIntervalMs: config.pollIntervalMs,
      ...(config.redisUrl
        ? { notifier: { type: "redis", url: config.redisUrl } }
        : {}),
    },
    { worker_mode: "worker" }
  )

  const emptyReport = (): DeliveryReport => ({
    type: "deliveries",
    lags: [],
    dueLags: [],
    seqs: [],
  })
  let report = emptyReport()
  for (let i = 0; i < config.subscribers; i++) {
    bus.subscribe(
      EVENT_NAME,
      async ({ data }: { data: BenchEventData }) => {
        if (i === 0) {
          const now = Date.now()
          report.lags.push(now - data.emitted_at)
          report.dueLags.push(now - data.due_at)
          report.seqs.push(data.seq)
        }
        if (config.subscriberMs > 0) {
          await sleep(config.subscriberMs)
        }
      },
      { subscriberId: `${SUBSCRIBER_ID_PREFIX}${i}` }
    )
  }

  const flush = () => {
    if (report.seqs.length) {
      process.send!(report)
      report = emptyReport()
    }
  }
  const timer = setInterval(flush, 250)

  process.on("message", async (message: { type: string }) => {
    if (message.type !== "stop") {
      return
    }
    await bus.__hooks.onApplicationShutdown()
    clearInterval(timer)
    flush()
    await knex.destroy()
    process.send!({ type: "stopped" }, () => process.exit(0))
  })

  await bus.__hooks.onApplicationStart()
  process.send!({ type: "ready" })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
