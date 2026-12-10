import { CompiledWorkflow } from "../definition/compile"
import { RunStatus } from "../definition/types"
import {
  EngineStoppedError,
  RunNotFoundError,
  RunNotStoredError,
} from "../errors"
import { Clock } from "../runtime/clock"
import type { Executor } from "../runtime/executor"
import { LiveRunError, waitingOn } from "../runtime/run-state"
import { isFinalRunStatus } from "../runtime/transitions"
import { deserializeError } from "../serialization/serializer"
import { RunRecord, Store } from "../store/store"
import { RunHandle } from "./types"

type FinishWaiter = {
  run: RunRecord
  resolve: (handle: RunHandle) => void
  reject: (error: unknown) => void
}

type AutoRetryWaiter = FinishWaiter & {
  compiled: CompiledWorkflow
}

export interface RunHandlesDeps {
  store: Store
  clock: Clock
  pollIntervalMs(): number
  isActive(runId: string): boolean
  checkImmediately(): boolean
  background(task: () => Promise<unknown>, description: string): void
}

/**
 * The callers waiting on runs for one condition. Runs settling on another
 * instance are seen through the notifier, which may lose messages, so waiters
 * also poll the store.
 */
class WaiterSet<W extends FinishWaiter> {
  #waiters = new Map<string, W[]>()
  #polls = new Map<string, unknown>()

  constructor(
    private readonly deps: RunHandlesDeps,
    private readonly stopped: () => boolean,
    private readonly check: (runId: string) => Promise<void>,
    private readonly describe: (runId: string) => string
  ) {}

  has(runId: string) {
    return this.#waiters.has(runId)
  }

  get(runId: string) {
    return this.#waiters.get(runId)
  }

  add(runId: string, waiter: W) {
    this.#waiters.set(runId, [...(this.#waiters.get(runId) ?? []), waiter])
    this.#poll(runId)
  }

  take(runId: string): W[] {
    const waiters = this.#waiters.get(runId) ?? []
    this.#waiters.delete(runId)
    this.#clearPoll(runId)
    return waiters
  }

  resolve(runId: string, handle: RunHandle) {
    this.take(runId).forEach(({ resolve }) => resolve(handle))
  }

  reject(runId: string, error: unknown) {
    this.take(runId).forEach(({ reject }) => reject(error))
  }

  /**
   * Stops polling and hands back every waiter.
   */
  drain(): W[] {
    for (const runId of [...this.#polls.keys()]) {
      this.#clearPoll(runId)
    }
    const waiters = [...this.#waiters.values()].flat()
    this.#waiters.clear()
    return waiters
  }

  #clearPoll(runId: string) {
    const poll = this.#polls.get(runId)
    if (poll !== undefined) {
      this.deps.clock.clearTimeout(poll)
      this.#polls.delete(runId)
    }
  }

  #poll(runId: string) {
    if (this.stopped()) {
      return
    }
    this.#clearPoll(runId)
    const timer = this.deps.clock.setTimeout(() => {
      this.#polls.delete(runId)
      this.deps.background(async () => {
        try {
          await this.check(runId)
        } finally {
          if (this.#waiters.has(runId)) {
            this.#poll(runId)
          }
        }
      }, this.describe(runId))
    }, this.deps.pollIntervalMs())
    this.#polls.set(runId, timer)
  }
}

/**
 * Builds run handles and keeps the callers waiting on a run: until it finishes
 * (`handle.wait()`), until an auto-retry sequence settles (`waitAutoRetry`),
 * or until its executor in this process goes idle.
 */
export class RunHandles {
  #stopped = false
  #finish: WaiterSet<FinishWaiter>
  #autoRetry: WaiterSet<AutoRetryWaiter>
  #idle = new Map<string, Array<(handle: RunHandle) => void>>()

  constructor(private readonly deps: RunHandlesDeps) {
    const stopped = () => this.#stopped
    this.#finish = new WaiterSet(
      deps,
      stopped,
      (runId) => this.#checkFinished(runId),
      (runId) => `Failed to check whether run ${runId} finished`
    )
    this.#autoRetry = new WaiterSet(
      deps,
      stopped,
      (runId) => this.#checkAutoRetry(runId),
      (runId) => `Failed to check auto-retry status of run ${runId}`
    )
  }

  fromExecutor(executor: Executor): RunHandle {
    const state = executor.state
    return this.#build({
      run: state.snapshot(),
      // A run whose final commit was fenced off did not finish here.
      finished: isFinalRunStatus(state.status) && !executor.lost,
      result: executor.resultValue,
      resultError: executor.resultError,
      errors: [...state.errors],
    })
  }

  fromRecord(record: RunRecord, opts: { existing?: boolean } = {}): RunHandle {
    return this.#build({
      run: record,
      finished: isFinalRunStatus(record.status),
      result: record.result,
      errors: (record.errors ?? []).map((error) => ({
        ...error,
        cause: deserializeError(error.error),
      })),
      existing: opts.existing,
    })
  }

  async load(runId: string): Promise<RunHandle> {
    const record = await this.deps.store.loadRun(runId, { steps: true })
    if (!record) {
      throw new RunNotFoundError(runId)
    }
    return this.fromRecord(record)
  }

  /**
   * Resolves when the executor holding the run in this process goes idle.
   */
  waitIdle(runId: string): Promise<RunHandle> {
    return new Promise<RunHandle>((resolve) => {
      this.#idle.set(runId, [...(this.#idle.get(runId) ?? []), resolve])
    })
  }

  /**
   * Waits for a run parked on automatic retry timers to either finish or park
   * on an async / manual-retry step.
   */
  waitAutoRetry(
    handle: RunHandle,
    compiled: CompiledWorkflow
  ): Promise<RunHandle> {
    if (handle.finished) {
      return Promise.resolve(handle)
    }
    if (this.#stopped) {
      return Promise.reject(this.#stoppedError(handle.run))
    }
    return new Promise<RunHandle>((resolve, reject) => {
      this.#autoRetry.add(handle.runId, {
        compiled,
        run: handle.run,
        resolve,
        reject,
      })
      if (this.deps.checkImmediately()) {
        this.deps.background(
          () => this.#checkAutoRetry(handle.runId),
          `Failed to check auto-retry status of run ${handle.runId}`
        )
      }
    })
  }

  hasAutoRetryWaiter(runId: string): boolean {
    return this.#autoRetry.has(runId)
  }

  executorIdle(executor: Executor) {
    const idleWaiters = this.#idle.get(executor.runId)
    // A run given up after a failed write continues from a resume timer.
    const resolveAutoRetry =
      this.#autoRetry.has(executor.runId) &&
      !executor.lost &&
      !executor.writeFailed &&
      !executor.parkedForAutoRetry
    if (!idleWaiters && !resolveAutoRetry) {
      return
    }
    const handle = this.fromExecutor(executor)
    if (idleWaiters) {
      this.#idle.delete(executor.runId)
      idleWaiters.forEach((resolve) => resolve(handle))
    }
    if (resolveAutoRetry) {
      this.#autoRetry.resolve(executor.runId, handle)
    }
  }

  finished(handle: RunHandle) {
    this.#finish.resolve(handle.runId, handle)
    this.#autoRetry.resolve(handle.runId, handle)
  }

  /**
   * Another instance reported that the run finished.
   */
  remoteFinished(runId: string, status: RunStatus) {
    if (!this.#finish.has(runId) && !this.#autoRetry.has(runId)) {
      return
    }
    this.deps.background(async () => {
      const record = await this.deps.store.loadRun(runId, { steps: true })
      const fallback =
        this.#finish.get(runId)?.[0]?.run ??
        this.#autoRetry.get(runId)?.[0]?.run
      if (fallback) {
        this.finished(this.fromRecord(record ?? { ...fallback, status }))
      }
    }, `Failed to load finished run ${runId}`)
  }

  /**
   * Another instance reported that a step entered the waiting state.
   */
  remoteStepWaiting(runId: string) {
    if (!this.#autoRetry.has(runId)) {
      return
    }
    this.deps.background(
      () => this.#checkAutoRetry(runId),
      `Failed to load waiting run ${runId}`
    )
  }

  start() {
    this.#stopped = false
  }

  /**
   * Stops polling and rejects every pending `wait()`: nothing in this process
   * would settle them any more.
   */
  stop() {
    this.#stopped = true
    const waiters = [...this.#finish.drain(), ...this.#autoRetry.drain()]
    for (const { run, reject } of waiters) {
      reject(
        new EngineStoppedError(
          `The workflow engine stopped before run ${run.id} of workflow "${run.workflowId}" finished`
        )
      )
    }
  }

  #stoppedError(run: RunRecord) {
    return new EngineStoppedError(
      `The workflow engine is stopped and cannot wait for run ${run.id} of workflow "${run.workflowId}"`
    )
  }

  #build(parts: {
    run: RunRecord
    finished: boolean
    result: unknown
    resultError?: unknown
    errors: LiveRunError[]
    existing?: boolean
  }): RunHandle {
    const { run } = parts
    const handle: RunHandle = {
      runId: run.id,
      workflowId: run.workflowId,
      transactionId: run.transactionId,
      status: run.status,
      ...parts,
      wait: () => {
        if (handle.finished) {
          return Promise.resolve(handle)
        }
        if (run.durability === "none") {
          return Promise.reject(new RunNotStoredError(run.id, run.workflowId))
        }
        if (this.#stopped) {
          return Promise.reject(this.#stoppedError(run))
        }
        return new Promise<RunHandle>((resolve, reject) => {
          this.#finish.add(run.id, { run, resolve, reject })
        })
      },
    }
    return handle
  }

  async #checkFinished(runId: string) {
    if (!this.#finish.has(runId) || this.deps.isActive(runId)) {
      return
    }
    const record = await this.deps.store.loadRun(runId)
    if (!record) {
      // Finished and not retained, so its outcome is gone.
      this.#finish.reject(runId, new RunNotFoundError(runId))
      return
    }
    if (isFinalRunStatus(record.status)) {
      const full = await this.deps.store.loadRun(runId, { steps: true })
      this.finished(this.fromRecord(full ?? record))
    }
  }

  async #checkAutoRetry(runId: string) {
    const waiters = this.#autoRetry.get(runId)
    if (!waiters || this.deps.isActive(runId)) {
      return
    }
    const record = await this.deps.store.loadRun(runId, { steps: true })
    if (!record) {
      this.#autoRetry.reject(runId, new RunNotFoundError(runId))
      return
    }
    if (isFinalRunStatus(record.status)) {
      this.finished(this.fromRecord(record))
      return
    }
    if (!isParkedForAutoRetryRecord(record, waiters[0].compiled)) {
      this.#autoRetry.resolve(runId, this.fromRecord(record))
    }
  }
}

function isParkedForAutoRetryRecord(
  record: RunRecord,
  compiled: CompiledWorkflow
): boolean {
  if (record.status === "running" || record.status === "compensating") {
    return true
  }
  return (
    record.status === "waiting" &&
    waitingOn(compiled, record.steps ?? []) !== "blocked"
  )
}
