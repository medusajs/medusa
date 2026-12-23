/**
 * One Medusa instance in its own process: the workflows module booted as an
 * application boots it (its loader, Postgres pools, Redis notifier, recovery
 * and worker mode), with the fixture workflows registered. The controller
 * drives it over IPC.
 *
 * Environment: MEDUSA_FF_WORKFLOW_ENGINE_V2 (always on), NODE_NAME, MODE
 * (shared | server | worker), DATABASE_URL (through the fault proxy),
 * JOURNAL_URL (direct), REDIS_URL (through the node's proxy, empty for no
 * notifier), FIXTURES, TIMINGS (JSON).
 */
import { MedusaApp, MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  ModulesSdkUtils,
  Modules,
  TransactionHandlerType,
  withEventGrouping,
} from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { Pool } from "pg"
import { FixtureSet } from "../fixtures/names"
import { RecordingEventBus } from "./event-bus"
import { addFault, clearFaults, installStoreFaults, StoreFault } from "./faults"
import { setNodeRuntime } from "./runtime"

const node = process.env.NODE_NAME!
const mode = (process.env.MODE ?? "shared") as "shared" | "server" | "worker"
const databaseUrl = process.env.DATABASE_URL!
const timings = JSON.parse(process.env.TIMINGS ?? "{}")

const journal = new Pool({ connectionString: process.env.JOURNAL_URL, max: 4 })
journal.on("error", () => undefined)
setNodeRuntime({ node, journal })
installStoreFaults()

// The fixtures load the SDK, so they are required once the runtime is set.
const { fixtureWorkflows } =
  require("../fixtures/workflows") as typeof import("../fixtures/workflows")

const log = (level: string, message: string) =>
  process.stdout.write(
    `${new Date().toISOString()} [${node}] ${level}: ${message}\n`
  )
const logger = {
  info: (m: string) => log("info", m),
  warn: (m: string) => log("warn", m),
  error: (m: string, e?: unknown) =>
    log("error", e ? `${m} ${(e as Error)?.stack ?? e}` : m),
  debug: () => undefined,
  log: (m: string) => log("info", m),
  activity: () => "",
  progress: () => undefined,
  failure: () => undefined,
  success: () => undefined,
  shouldLog: () => true,
  setLogLevel: () => undefined,
  unsetLogLevel: () => undefined,
} as any

// Errors the engine already handles must not take the node down; a crash is
// always on purpose here.
process.on("unhandledRejection", (error) =>
  logger.error("unhandled rejection", error)
)
process.on("uncaughtException", (error) =>
  logger.error("uncaught exception", error)
)

async function boot() {
  const pgConnection = ModulesSdkUtils.createPgConnection({
    clientUrl: databaseUrl,
    pool: { min: 0, max: 5, acquireTimeoutMillis: 2_000 },
  })
  const eventBus = withEventGrouping(
    new RecordingEventBus(node, journal) as any
  )

  const app = await MedusaApp({
    workerMode: mode,
    modulesConfig: {
      [Modules.WORKFLOW_ENGINE]: {
        resolve: "@medusajs/workflows",
        options: {
          instanceId: node,
          pollIntervalMs: timings.pollIntervalMs,
          shutdownGraceMs: timings.shutdownGraceMs,
          maxConcurrentRuns: 50,
          recovery: {
            heartbeatIntervalMs: timings.heartbeatIntervalMs,
            leaseTtlMs: timings.leaseTtlMs,
            reaperIntervalMs: timings.reaperIntervalMs,
          },
          ...(process.env.REDIS_URL
            ? { notifier: { type: "redis", url: process.env.REDIS_URL } }
            : {}),
        },
      },
    },
    injectedDependencies: {
      [ContainerRegistrationKeys.PG_CONNECTION]: pgConnection,
      [ContainerRegistrationKeys.LOGGER]: logger,
      [ContainerRegistrationKeys.CONFIG_MODULE]: {
        projectConfig: { databaseUrl, workerMode: mode },
        modules: {},
      },
      [Modules.EVENT_BUS]: eventBus,
    },
  })

  const service = app.modules[Modules.WORKFLOW_ENGINE] as any
  await service.registerWorkflows(
    fixtureWorkflows((process.env.FIXTURES ?? "base") as FixtureSet)
  )
  await app.onApplicationStart()
  return { app, service, pgConnection }
}

type Command = { id: number; cmd: string; args: any }

function stepKey(args: any) {
  return {
    action: TransactionHandlerType.INVOKE,
    transactionId: args.transactionId,
    stepId: args.stepId,
    workflowId: args.workflowId,
  }
}

function summarize(result: any) {
  return {
    status: result?.transaction?.getState?.() ?? result?.transaction?.state,
    result: result?.result,
    errors: (result?.errors ?? []).map((e: any) => ({
      action: e?.action,
      handlerType: e?.handlerType,
      message: e?.error?.message ?? String(e?.error ?? e),
    })),
  }
}

boot()
  .then(({ app, service, pgConnection }) => {
    const finished = new Map<string, { state: string; at: number }>()
    let stopping = false
    const stop = async (graceMs?: number) => {
      if (stopping) {
        return
      }
      stopping = true
      if (graceMs !== undefined) {
        // The module's prepare-shutdown hook uses its own grace option.
        await service.engine_.shutdown({ graceMs })
      }
      await app.onApplicationPrepareShutdown()
      await app.onApplicationShutdown()
      await pgConnection.destroy().catch(() => undefined)
      MedusaModule.clearInstances()
      await journal.end().catch(() => undefined)
    }

    process.on("SIGTERM", () => {
      log("info", "SIGTERM: shutting down")
      stop().finally(() => process.exit(0))
    })

    process.on("message", async ({ id, cmd, args }: Command) => {
      const reply = (result: unknown, error?: unknown) =>
        process.send!({
          id,
          result,
          error: error
            ? { message: (error as Error)?.message ?? String(error) }
            : undefined,
        })
      try {
        switch (cmd) {
          case "run": {
            const run = service.run(args.workflowId, {
              input: args.input,
              transactionId: args.transactionId,
              throwOnError: false,
            })
            if (!args.await) {
              run.catch((error: unknown) =>
                logger.warn(`run ${args.transactionId} rejected: ${error}`)
              )
              return reply({ status: "started" })
            }
            return reply(summarize(await run))
          }
          case "setStepSuccess":
            await service.setStepSuccess({
              idempotencyKey: stepKey(args),
              stepResponse: new StepResponse(args.response ?? { by: node }),
              options: { throwOnError: false },
            })
            return reply({ ok: true })
          case "setStepFailure":
            await service.setStepFailure({
              idempotencyKey: stepKey(args),
              stepResponse: new Error(args.message ?? "failed from outside"),
              options: { throwOnError: false },
            })
            return reply({ ok: true })
          case "retryStep":
            await service.retryStep({
              idempotencyKey: stepKey(args),
              options: { throwOnError: false },
            })
            return reply({ ok: true })
          case "cancel":
            return reply(
              summarize(
                await service.cancel(args.workflowId, {
                  transactionId: args.transactionId,
                  throwOnError: false,
                })
              )
            )
          case "retryCompensation":
            await service.engine_.retryCompensation({
              workflowId: args.workflowId,
              transactionId: args.transactionId,
            })
            return reply({ ok: true })
          case "subscribe":
            // Records the run's onFinish, which reaches this node through the
            // notifier when the run finishes on another node.
            await service.subscribe({
              workflowId: args.workflowId,
              transactionId: args.transactionId,
              subscriberId: `e2e-${args.transactionId}`,
              subscriber: (event: any) => {
                if (event.eventType === "onFinish") {
                  finished.set(args.transactionId, {
                    state: event.state,
                    at: Date.now(),
                  })
                }
              },
            })
            return reply({ ok: true })
          case "finishedSeen":
            return reply(finished.get(args.transactionId) ?? null)
          case "addFault":
            return reply({ id: addFault(args as StoreFault) })
          case "clearFaults":
            clearFaults()
            return reply({ ok: true })
          case "shutdown":
            await stop(args?.graceMs)
            reply({ ok: true })
            return process.exit(0)
          case "ping":
            return reply({ node, mode })
          default:
            throw new Error(`Unknown command ${cmd}`)
        }
      } catch (error) {
        reply(undefined, error)
      }
    })

    process.send!({ ready: true })
  })
  .catch((error) => {
    logger.error("boot failed", error)
    process.exit(1)
  })
