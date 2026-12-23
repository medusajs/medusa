import { ulid } from "ulid"
import { CompiledWorkflow } from "../definition/compile"
import { WorkflowRegistry } from "../definition/registry"
import {
  ClaimedSchedule,
  Lease,
  NewRun,
  RunRecord,
  ScheduleSpec,
  Store,
} from "../store/store"
import { nextFireTime } from "./cron"
import { runTimeoutTimer } from "./timers"

export function scheduledWorkflowIds(registry: WorkflowRegistry): string[] {
  return registry
    .list()
    .filter((compiled) => compiled.definition.options.schedule)
    .map((compiled) => compiled.id)
}

export function scheduleSpec(compiled: CompiledWorkflow): ScheduleSpec {
  const schedule = compiled.definition.options.schedule!
  return {
    workflowId: compiled.id,
    cron: schedule.cron ?? null,
    intervalMs: schedule.intervalMs ?? null,
    concurrency: schedule.concurrency ?? "forbid",
    numberOfExecutions: schedule.numberOfExecutions ?? null,
    definitionHash: compiled.hash,
  }
}

/**
 * Returns the next fire time computed for a new schedule; one that exists
 * keeps its own.
 */
export async function upsertSchedule(store: Store, compiled: CompiledWorkflow) {
  const spec = scheduleSpec(compiled)
  const next = nextFireTime(spec, await store.now())
  await store.upsertSchedule(spec, next)
  return next
}

export interface FireScheduleDeps {
  store: Store
  registry: WorkflowRegistry
  owner: string
  leaseTtlMs: number
  /**
   * Called with the next fire, so the dispatcher checks for it then.
   */
  wakeAt?(at: Date): void
  logger: {
    error(message: string, error?: unknown): void
    warn(message: string): void
  }
  driveCreatedRun(
    compiled: CompiledWorkflow,
    record: RunRecord,
    lease: Lease | null
  ): Promise<unknown>
}

/**
 * Atomically advances a claimed schedule to its next fire and, unless blocked
 * by an active run under `concurrency: "forbid"`, creates and leases the run
 * in the same write before driving it.
 */
export async function fireSchedule(
  deps: FireScheduleDeps,
  { schedule, now }: ClaimedSchedule
) {
  const compiled = deps.registry.find(schedule.workflowId)
  if (!compiled) {
    return
  }

  const fireTime = schedule.nextFireAt!
  // Missed fires collapse into this one: the next fire is computed from now.
  const nextFireAt = nextFireTime(
    schedule,
    new Date(Math.max(now.getTime(), fireTime.getTime()))
  )

  const workflowOptions = compiled.definition.options
  const id = `wf_run_${ulid()}`
  const timeoutMs = workflowOptions.timeoutMs ?? null
  const run: NewRun = {
    id,
    workflowId: compiled.id,
    transactionId: `schedule:${schedule.workflowId}:${fireTime.toISOString()}`,
    status: "running",
    // Scheduled runs are stored in full unless `summary` was asked for.
    durability:
      workflowOptions.durability === "summary" ? compiled.durability : "full",
    definitionHash: compiled.hash,
    input: { scheduledFor: fireTime.toISOString() },
    context: {},
    metadata: {},
    errors: [],
    flags: {},
    parentRunId: null,
    parentStepId: null,
    idempotent: !!workflowOptions.idempotent,
    retentionMs: workflowOptions.retentionTimeMs ?? null,
    cancelRequestedAt: null,
    timeoutMs,
  }

  const result = await deps.store.triggerSchedule({
    workflowId: schedule.workflowId,
    owner: deps.owner,
    nextFireAt,
    fire: {
      run,
      lease: { owner: deps.owner, ttlMs: deps.leaseTtlMs },
      timers: timeoutMs ? [runTimeoutTimer(run, timeoutMs)] : [],
      forbidIfActive: schedule.concurrency === "forbid",
    },
  })

  if (result.kind === "lost") {
    return
  }

  if (result.kind === "skipped") {
    if (nextFireAt) {
      deps.wakeAt?.(nextFireAt)
    }
    if (result.reason === "active") {
      deps.logger.warn(
        `Skipped a fire of "${schedule.workflowId}": the previous run is still running`
      )
    }
    return
  }

  const nextRemaining =
    schedule.remaining !== null ? schedule.remaining - 1 : null
  if (nextRemaining !== 0 && nextFireAt) {
    deps.wakeAt?.(nextFireAt)
  }

  if (result.kind !== "created") {
    return
  }

  try {
    await deps.driveCreatedRun(
      compiled,
      { ...result.run, steps: [] },
      result.lease
    )
  } catch (error) {
    deps.logger.error(`Scheduled run of "${schedule.workflowId}" failed`, error)
  }
}
