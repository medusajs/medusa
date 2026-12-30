import type { InstanceMode } from "../engine/types"
import type { Outbox } from "../outbox/outbox"
import { OwnedStepRef, Store } from "../store/store"
import { PeriodicTask } from "./periodic"

// Schedules no instance has registered for this long are removed.
export const STALE_SCHEDULE_MS = 24 * 60 * 60_000
const SCHEDULE_TOUCH_INTERVAL_MS = 60 * 60_000
const RETENTION_CLEANUP_INTERVAL_MS = 30 * 60_000

// Orphaned timers and staged messages are swept in bounded batches. A staged
// message is only an orphan long after its group could still be released.
const ORPHAN_SWEEP_LIMIT = 1000
const ORPHAN_SWEEP_BATCHES = 10
const ORPHAN_OUTBOX_STALE_MS = 7 * 24 * 60 * 60 * 1000
// Runs of dead instances are rescheduled in batches until none are left, up
// to a bound per reaper tick.
const EXPIRED_LEASE_BATCH = 100
const EXPIRED_LEASE_BATCHES = 10
// Waiting runs checked for a missing continuation per reaper tick. The check
// walks every waiting run over successive ticks.
const STRANDED_PAGE = 500
// Retention deletes at most this many batches per tick. The next tick
// continues, so one expiry wave cannot pin every worker on one delete.
const RETENTION_BATCHES = 10

/**
 * How long an instance may go without a heartbeat before the steps and timers
 * it holds are taken from it.
 */
export function ownerTimeoutMs(heartbeatIntervalMs: number) {
  return heartbeatIntervalMs * 3
}

export interface EngineTasksDeps {
  store: Store
  instanceId: string
  mode: InstanceMode
  leaseTtlMs: number
  /**
   * Set when recovery is on.
   */
  recovery?: { heartbeatIntervalMs: number; reaperIntervalMs: number }
  /**
   * Whether this instance dispatches timers and schedules.
   */
  dispatches: boolean
  outbox?: Outbox
  scheduledWorkflowIds(): string[]
  activeRunIds(): string[]
  /**
   * Async step attempts whose handlers this instance runs.
   */
  ownedSteps(): OwnedStepRef[]
  wakeWorkers(): void
  now(): number
  logger: { warn(message: string): void }
}

/**
 * The background tasks an engine instance runs: heartbeats, the reaper,
 * schedule bookkeeping, extension tasks and retention.
 */
export function engineTasks(deps: EngineTasksDeps): PeriodicTask[] {
  const { store, recovery } = deps
  const tasks: PeriodicTask[] = []

  // Heartbeats keep the worker alive and renew leases for runs this instance
  // is actively driving. One live worker reaps for all of them.
  let reaps = false
  // Since when this instance's heartbeats have succeeded. After a database
  // outage, other live instances need an owner timeout to heartbeat again
  // before the reaper may judge them dead.
  let heartbeatingSince: number | null = null
  // Heartbeats report the lowest live instance that dispatches as the reaper.
  // With none for a whole lease, timers, retries and async steps stall.
  let noDispatcherSince: number | null = null
  let warnedNoDispatcher = false
  const checkDispatchers = (reaper: string | null) => {
    if (reaper) {
      noDispatcherSince = null
      warnedNoDispatcher = false
      return
    }
    noDispatcherSince ??= deps.now()
    if (
      !warnedNoDispatcher &&
      deps.now() - noDispatcherSince >= deps.leaseTtlMs
    ) {
      warnedNoDispatcher = true
      deps.logger.warn(
        `WARNING: No instance dispatches workflow work: every live instance runs in server mode. Timers, retries, schedules and async steps will not run until an instance in worker or shared mode starts.`
      )
    }
  }

  if (recovery) {
    tasks.push({
      name: "heartbeat",
      everyMs: recovery.heartbeatIntervalMs,
      run: async () => {
        const { reaper } = await store
          .heartbeat(
            { id: deps.instanceId, mode: deps.mode },
            {
              liveMs: deps.leaseTtlMs,
              renewRunIds: deps.activeRunIds(),
              leaseTtlMs: deps.leaseTtlMs,
            }
          )
          .catch((error) => {
            heartbeatingSince = null
            throw error
          })
        heartbeatingSince ??= deps.now()
        reaps = reaper === deps.instanceId
        checkDispatchers(reaper)
      },
    })
  }

  if (recovery && deps.dispatches) {
    // Only this instance knows which of the steps it owns lost their handler,
    // such as one whose start was written but reported as failed. It is alive,
    // so the reaper's sweep of dead owners never covers them.
    tasks.push({
      name: "unstarted steps",
      everyMs: recovery.reaperIntervalMs,
      run: async () => {
        const recovered = await store.recoverUnstartedSteps(
          deps.instanceId,
          deps.ownedSteps(),
          recovery.heartbeatIntervalMs
        )
        if (recovered.length) {
          deps.wakeWorkers()
        }
      },
    })

    let strandedCursor: string | null = null
    tasks.push({
      name: "reaper",
      everyMs: recovery.reaperIntervalMs,
      run: async () => {
        if (
          !reaps ||
          heartbeatingSince === null ||
          deps.now() - heartbeatingSince <
            ownerTimeoutMs(recovery.heartbeatIntervalMs)
        ) {
          return
        }
        let rescheduled = 0
        for (let i = 0; i < EXPIRED_LEASE_BATCHES; i++) {
          const batch =
            await store.scheduleExpiredLeaseResumes(EXPIRED_LEASE_BATCH)
          rescheduled += batch.length
          if (batch.length < EXPIRED_LEASE_BATCH) {
            break
          }
        }
        const stranded = await store.scheduleStrandedResumes(
          strandedCursor,
          STRANDED_PAGE
        )
        strandedCursor = stranded.last
        if (rescheduled || stranded.runIds.length) {
          deps.wakeWorkers()
        }

        const now = (await store.now()).getTime()
        const orphaned = await store.recoverOrphanedSteps(
          new Date(now - ownerTimeoutMs(recovery.heartbeatIntervalMs))
        )
        if (orphaned.length) {
          deps.wakeWorkers()
        }
        // Well past the point where its steps were recovered.
        await store.deleteStaleWorkers(new Date(now - deps.leaseTtlMs * 10))
      },
    })
  }

  // With recovery on, one elected worker runs maintenance. Without it there
  // is no election, so the dispatching instance runs it.
  const leaderOnly = !!recovery
  const whenLeader = (run: () => Promise<unknown>) => async () => {
    if (leaderOnly && !reaps) {
      return
    }
    await run()
  }

  // Without recovery nothing renews a lease, so one that expired belongs to a
  // run whose instance stopped mid-run. Such a run is cancelled, not resumed:
  // it is found a lease (a day) late, too late to carry on with its work.
  const cancelAbandonedRuns = async () => {
    let found = 0
    for (let i = 0; i < EXPIRED_LEASE_BATCHES; i++) {
      const batch = await store.scheduleExpiredLeaseResumes(
        EXPIRED_LEASE_BATCH,
        { cancel: true }
      )
      found += batch.length
      if (batch.length < EXPIRED_LEASE_BATCH) {
        break
      }
    }
    if (found) {
      deps.logger.warn(
        `Found ${found} workflow executions that no instance was continuing. Without recovery, those whose instance stopped mid-run are cancelled and compensated, and the others resumed.`
      )
      deps.wakeWorkers()
    }
  }

  if (deps.dispatches) {
    tasks.push({
      name: "schedules",
      everyMs: SCHEDULE_TOUCH_INTERVAL_MS,
      whenActive: true,
      run: whenLeader(async () => {
        await store.touchSchedules(deps.scheduledWorkflowIds())
        await store.deleteStaleSchedules(
          new Date((await store.now()).getTime() - STALE_SCHEDULE_MS)
        )
      }),
    })
    for (const task of deps.outbox?.periodicTasks() ?? []) {
      tasks.push({ ...task, run: whenLeader(() => task.run()) })
    }
    tasks.push({
      name: "retention",
      everyMs: RETENTION_CLEANUP_INTERVAL_MS,
      whenActive: true,
      run: whenLeader(async () => {
        if (!recovery) {
          await cancelAbandonedRuns()
        }
        await store.deleteExpired({ maxBatches: RETENTION_BATCHES })
        for (let i = 0; i < ORPHAN_SWEEP_BATCHES; i++) {
          const deleted = await store.deleteOrphans({
            limit: ORPHAN_SWEEP_LIMIT,
            outboxStaleMs: ORPHAN_OUTBOX_STALE_MS,
          })
          if (deleted < ORPHAN_SWEEP_LIMIT) {
            break
          }
        }
      }),
    })
  }

  return tasks
}
