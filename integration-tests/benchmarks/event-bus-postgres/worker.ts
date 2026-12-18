import { setTimeout as sleep } from "node:timers/promises"
import {
  connect,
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

  let report: DeliveryReport = { type: "deliveries", lags: [], seqs: [] }
  for (let i = 0; i < config.subscribers; i++) {
    bus.subscribe(
      EVENT_NAME,
      async ({ data }: { data: { seq: number; emitted_at: number } }) => {
        if (i === 0) {
          report.lags.push(Date.now() - data.emitted_at)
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
      report = { type: "deliveries", lags: [], seqs: [] }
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
