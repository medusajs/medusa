import { RunStatus, WorkflowOptions } from "../definition/types"
import { Clock } from "../runtime/clock"
import { EngineExtension } from "../runtime/middleware"
import { LiveRunError } from "../runtime/run-state"
import type { Outbox } from "../outbox/outbox"
import { Notifier } from "../signals/notifier"
import { RunRecord, Store } from "../store/store"

export type InstanceMode = "shared" | "worker" | "server"

export interface EngineLogger {
  error(message: string, error?: unknown): void
  warn(message: string): void
}

export interface RecoveryConfig {
  heartbeatIntervalMs?: number
  /**
   * How long a lease is held after it is granted, and how long its owner may
   * go without a heartbeat before it expires. Defaults to 30 seconds. Without
   * recovery, leases last 24 hours.
   */
  leaseTtlMs?: number
  reaperIntervalMs?: number
}

export interface EngineConfig {
  store?: Store
  /**
   * The largest step output, compensation input or error a stored run keeps,
   * serialized. A step whose output is larger fails permanently. Defaults to
   * 16 MiB.
   */
  maxStepOutputBytes?: number
  /**
   * Identifies this process in leases, claims and heartbeats.
   */
  instanceId?: string
  /**
   * `server` instances run sync segments only and leave async steps,
   * continuations, timers and schedules to `worker` or `shared` instances.
   */
  mode?: InstanceMode
  clock?: Clock
  /**
   * Heartbeats, which keep the instance's leases held, and the reaper that
   * resumes runs held by dead instances. Off when false or not set: leases
   * then last 24 hours, and retention cancels a run whose lease expired.
   */
  recovery?: RecoveryConfig | false
  notifier?: Notifier
  /**
   * Holds the grouped events of runs until their root run succeeds.
   */
  outbox?: Outbox
  extensions?: EngineExtension[]
  logger?: EngineLogger
  /**
   * How often an idle dispatcher checks for due work. Defaults to 1000 ms, or
   * 30000 ms once the notifier is subscribed.
   */
  pollIntervalMs?: number
  /**
   * How often an idle dispatcher checks for due work while the notifier is
   * configured but not subscribed or not connected, instead of
   * `pollIntervalMs`. For a long `pollIntervalMs` that relies on the
   * notifier. Without it, the poll interval does not depend on the
   * connection.
   */
  fallbackPollIntervalMs?: number
  /**
   * How often a handle waiting for a run that executes in another process
   * checks the store, in case the notifier's `runFinished` is lost. Defaults
   * to the poll interval.
   */
  handlePollIntervalMs?: number
  /**
   * Lets the store go idle when there is no work, for databases that suspend
   * when unused. The dispatcher asks the store when the next timer or
   * schedule is due after each pass (`Store.nextWorkDueAt`) and sleeps until
   * then, polling as usual for a minute after its last work; retention and
   * schedule upkeep run only while the store is in use,
   * at least every 12 hours; and the outbox republishes only after failures
   * (`OutboxOptions.quiet`). Pair it with a long `pollIntervalMs` and
   * without recovery, whose heartbeats use the store every few seconds.
   */
  quietWhenIdle?: boolean
  /**
   * Upper bound on runs this instance executes at once from timers and
   * schedules.
   */
  maxConcurrentRuns?: number
  timerClaimMs?: number
  /**
   * How long a timer for a changed workflow definition waits for an instance
   * that knows the old definition.
   */
  definitionGraceMs?: number
  /**
   * How long a resumed run with no explicit `retentionTimeMs` is kept after
   * finishing so callers awaiting `handle.wait()` on another instance can read
   * its result. Defaults to 60 seconds.
   */
  ephemeralRetentionMs?: number
  /**
   * Start the dispatcher and recovery loops on first use. Defaults to true.
   */
  autoBoot?: boolean
}

export interface StartOptions {
  workflowId: string
  /**
   * Defaults to a new ulid.
   */
  transactionId?: string
  input?: unknown
  context?: Record<string, unknown>
  metadata?: Record<string, unknown>
  /**
   * Process-local values handed to every step of this run. Never stored.
   */
  locals?: Record<string, unknown>
  /**
   * Links the run to the step that started it. With `completeStep`, the parent
   * step must be waiting, and the child's outcome completes it.
   */
  parent?: {
    runId: string
    stepId: string
    completeStep?: boolean
  }
  /**
   * When false, the transaction id is not checked for an existing run.
   */
  unique?: boolean
  /**
   * Per-call overrides of the workflow options.
   */
  options?: Partial<WorkflowOptions>
}

export interface WorkflowLoader {
  ids(): string[]
  load(workflowId: string): void | Promise<void>
}

export interface StepTarget {
  runId?: string
  workflowId?: string
  transactionId?: string
  stepId: string
  /**
   * The attempt the completion is for. Without it, the step's current
   * attempt.
   */
  attempt?: number
}

export interface RunTarget {
  runId?: string
  workflowId?: string
  transactionId?: string
  /**
   * A run that was never stored (durability `none`) can only be cancelled
   * from the snapshot its handle returned.
   */
  snapshot?: RunRecord
  locals?: Record<string, unknown>
}

export interface RunHandle {
  runId: string
  workflowId: string
  transactionId: string
  status: RunStatus
  finished: boolean
  run: RunRecord
  result: unknown
  resultError?: unknown
  errors: LiveRunError[]
  /**
   * Set when `start` found a finished run for an idempotent workflow and
   * returned it without running.
   */
  existing?: boolean
  wait(): Promise<RunHandle>
}

export interface ContinueOptions {
  /**
   * Takes the run over even if another instance holds its lease.
   */
  force?: boolean
  /**
   * A step whose retry is due: it moves from `retry_scheduled` to its next
   * attempt.
   */
  retryStepId?: string
  /**
   * The resume timer that led here, deleted with the run's next commit.
   */
  completeTimer?: { id: string; generation: number }
}

/**
 * How an attempt to continue a run inline ended: another holder of the run
 * must act first (`busy`), its executor in this process was told to reload
 * (`notified`), or this call is done with it.
 */
export type ContinueResult =
  | {
      outcome: "notified" | "done"
      handle?: RunHandle
      /**
       * Whether a commit of the run deleted `completeTimer`.
       */
      timerCompleted?: boolean
    }
  | { outcome: "busy"; handle?: undefined }
