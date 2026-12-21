import { setTimeout as wait } from "timers/promises"
import { createEngine, Engine, EngineConfig } from "../../../engine"
import { Clock } from "../../../runtime/clock"
import { isFinalRunStatus } from "../../../runtime/transitions"
import { MemoryStore } from "../../../store/memory/memory-store"
import { RunRecord, StepRecord, Store, TimerKind } from "../../../store/store"
import { flushPromises } from "../testing"

/**
 * A fault-injection harness: several engine instances over one store, a clock
 * the test drives, and faults injected at store calls. After a scenario,
 * `violations()` checks that no run is stuck and that every step that started
 * was succeeded, re-run or compensated.
 */

export interface InspectedRun extends RunRecord {
  steps: StepRecord[]
  lease: { owner: string; expiresAt: number } | null
}

export interface Inspection {
  now: number
  runs: InspectedRun[]
  timers: Array<{ id: string; kind: TimerKind; runId: string; dueAt: Date }>
}

/**
 * Where the instances keep their state, and how time passes for it.
 */
export interface Backend {
  name: string
  store: Store
  /**
   * The store's clock, in ms.
   */
  now(): number
  inspect(): Promise<Inspection>
  /**
   * Lets `ms` of time pass, for the store and every instance.
   */
  advance(ms: number): Promise<void>
  /**
   * A clock for one instance, `skewMs` off the store's, that stops when the
   * instance is killed.
   */
  clock(instance: string): Clock
  setSkew(instance: string, skewMs: number): void
  kill(instance: string): void
  close?(): Promise<void>
}

/**
 * A clock the test moves. Each instance sees it through a view that can be
 * skewed or killed.
 */
export class SimClock {
  #now: number
  #timers = new Map<number, { at: number; fn: () => void; owner: string }>()
  #nextId = 1
  #dead = new Set<string>()
  #skew = new Map<string, number>()

  constructor(start = Date.UTC(2026, 0, 1)) {
    this.#now = start
  }

  now() {
    return this.#now
  }

  view(owner: string): Clock {
    return {
      now: () => this.#now + (this.#skew.get(owner) ?? 0),
      setTimeout: (fn, ms) => {
        if (this.#dead.has(owner)) {
          return -1
        }
        const id = this.#nextId++
        this.#timers.set(id, { at: this.#now + Math.max(ms, 0), fn, owner })
        return id
      },
      clearTimeout: (handle) => {
        this.#timers.delete(handle as number)
      },
    }
  }

  setSkew(owner: string, skewMs: number) {
    this.#skew.set(owner, skewMs)
  }

  kill(owner: string) {
    this.#dead.add(owner)
    for (const [id, timer] of this.#timers) {
      if (timer.owner === owner) {
        this.#timers.delete(id)
      }
    }
  }

  async advance(ms: number) {
    const target = this.#now + ms
    for (;;) {
      const due = [...this.#timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      if (!due) {
        break
      }
      this.#timers.delete(due[0])
      this.#now = Math.max(this.#now, due[1].at)
      due[1].fn()
      await flushPromises(5)
    }
    this.#now = target
    await flushPromises(5)
  }
}

export function memoryBackend(): Backend {
  const clock = new SimClock()
  const store = new MemoryStore({ clock: clock.view("store") })
  return {
    name: "memory",
    store,
    now: () => clock.now(),
    inspect: async () => store.inspect() as unknown as Inspection,
    advance: (ms) => clock.advance(ms),
    clock: (instance) => clock.view(instance),
    setSkew: (instance, skewMs) => clock.setSkew(instance, skewMs),
    kill: (instance) => clock.kill(instance),
  }
}

/**
 * The real clock, skewed per instance, with timers that stop when their
 * instance is killed. For stores whose clock the test cannot move.
 */
export class RealClockHub {
  #dead = new Set<string>()
  #skew = new Map<string, number>()
  #timers = new Map<string, Set<NodeJS.Timeout>>()

  view(owner: string): Clock {
    return {
      now: () => Date.now() + (this.#skew.get(owner) ?? 0),
      setTimeout: (fn, ms) => {
        if (this.#dead.has(owner)) {
          return undefined
        }
        const set = this.#timers.get(owner) ?? new Set()
        this.#timers.set(owner, set)
        const handle = setTimeout(
          () => {
            set.delete(handle)
            fn()
          },
          Math.max(ms, 0)
        )
        set.add(handle)
        return handle
      },
      clearTimeout: (handle) => {
        clearTimeout(handle as NodeJS.Timeout)
        this.#timers.get(owner)?.delete(handle as NodeJS.Timeout)
      },
    }
  }

  setSkew(owner: string, skewMs: number) {
    this.#skew.set(owner, skewMs)
  }

  kill(owner: string) {
    this.#dead.add(owner)
    for (const handle of this.#timers.get(owner) ?? []) {
      clearTimeout(handle)
    }
    this.#timers.delete(owner)
  }

  killAll() {
    for (const owner of this.#timers.keys()) {
      this.kill(owner)
    }
  }
}

export interface Fault {
  method: string
  when: "before" | "after"
  /**
   * `crash` stops the instance: the call and every later one never return,
   * and its timers stop. `drop` loses the reply: the call fails, after it was
   * applied when `when` is `after`.
   */
  action: "crash" | "drop"
  match?: (args: any[]) => boolean
  /**
   * Matching calls to let through before the fault applies.
   */
  skip?: number
  /**
   * How many matching calls the fault applies to. Defaults to 1.
   */
  times?: number
}

export class ReplyLostError extends Error {
  constructor(method: string) {
    super(`The reply to ${method} was lost`)
    this.name = "ReplyLostError"
  }
}

const never = () => new Promise<never>(() => undefined)

export class SimInstance {
  readonly engine: Engine
  readonly errors: Array<{ message: string; error?: unknown }> = []
  #faults: Array<Fault & { seen: number; applied: number }> = []
  #dead = false
  #disconnectedUntil = 0
  readonly #clock: Clock
  calls = 0

  constructor(
    readonly id: string,
    readonly sim: Simulation,
    config: EngineConfig
  ) {
    const store = this.#faultyStore(sim.backend.store)
    this.#clock = sim.backend.clock(id)
    this.engine = createEngine({
      instanceId: id,
      clock: this.#clock,
      store,
      recovery: {
        heartbeatIntervalMs: 100,
        leaseTtlMs: 500,
        reaperIntervalMs: 100,
      },
      pollIntervalMs: 50,
      timerClaimMs: 500,
      logger: {
        error: (message, error) => this.errors.push({ message, error }),
        warn: (message) => this.errors.push({ message }),
      },
      ...config,
    })
  }

  get dead() {
    return this.#dead
  }

  inject(fault: Fault) {
    this.#faults.push({ ...fault, seen: 0, applied: 0 })
  }

  crashOn(fault: Omit<Fault, "action">) {
    this.inject({ ...fault, action: "crash" })
  }

  dropOn(fault: Omit<Fault, "action">) {
    this.inject({ ...fault, action: "drop" })
  }

  clearFaults() {
    this.#faults = []
  }

  /**
   * Stops the instance between two store calls: nothing it does from now on
   * reaches the store, and its timers stop.
   */
  crash() {
    if (this.#dead) {
      return
    }
    this.#dead = true
    this.sim.backend.kill(this.id)
  }

  /**
   * Every store call fails for the next `ms`, as in a database outage.
   */
  disconnect(ms: number) {
    this.#disconnectedUntil = this.#clock.now() + ms
  }

  setSkew(skewMs: number) {
    this.sim.backend.setSkew(this.id, skewMs)
  }

  #fault(method: string, when: Fault["when"], args: unknown[]) {
    for (const fault of this.#faults) {
      if (fault.method !== method || fault.when !== when) {
        continue
      }
      if (fault.applied >= (fault.times ?? 1)) {
        continue
      }
      if (fault.match && !fault.match(args)) {
        continue
      }
      fault.seen++
      if (fault.seen <= (fault.skip ?? 0)) {
        continue
      }
      fault.applied++
      return fault.action
    }
    return undefined
  }

  #faultyStore(inner: Store): Store {
    return new Proxy(inner, {
      get: (target, prop, receiver) => {
        const value = Reflect.get(target, prop, receiver)
        if (typeof value !== "function" || typeof prop !== "string") {
          return value
        }
        return async (...args: unknown[]) => {
          if (this.#dead) {
            return never()
          }
          this.calls++
          if (this.#clock.now() < this.#disconnectedUntil) {
            throw new ReplyLostError(prop)
          }
          const before = this.#fault(prop, "before", args)
          if (before === "crash") {
            this.crash()
            return never()
          }
          if (before === "drop") {
            throw new ReplyLostError(prop)
          }
          const result = await value.apply(target, args)
          if (this.#dead) {
            return never()
          }
          const after = this.#fault(prop, "after", args)
          if (after === "crash") {
            this.crash()
            return never()
          }
          if (after === "drop") {
            throw new ReplyLostError(prop)
          }
          return result
        }
      },
    })
  }
}

/**
 * What a step handler did, in the order it happened.
 */
export interface JournalEntry {
  runId: string
  stepId: string
  action: "invoke" | "compensate"
  attempt: number
  phase: "start" | "end"
  /**
   * The instance that ran the handler.
   */
  instance?: string
}

export class Simulation {
  readonly instances: SimInstance[] = []
  readonly journal: JournalEntry[] = []

  constructor(readonly backend: Backend) {}

  instance(id: string, config: EngineConfig = {}) {
    const instance = new SimInstance(id, this, config)
    this.instances.push(instance)
    return instance
  }

  record(entry: JournalEntry) {
    this.journal.push({ ...entry, instance: this.currentInstance() })
  }

  /**
   * The instance whose step the caller runs in.
   */
  currentInstance() {
    return this.instances.find((instance) => instance.engine.currentScope())?.id
  }

  get live() {
    return this.instances.filter((instance) => !instance.dead)
  }

  advance(ms: number) {
    return this.backend.advance(ms)
  }

  /**
   * Lets time pass in small steps until the check holds.
   */
  async until(
    check: () => boolean | Promise<boolean>,
    { maxMs = 30_000, stepMs = 25 } = {}
  ) {
    for (let elapsed = 0; elapsed <= maxMs; elapsed += stepMs) {
      if (await check()) {
        return
      }
      await this.backend.advance(stepMs)
    }
    throw new Error(`Condition not met within ${maxMs}ms`)
  }

  async run(runId: string) {
    const inspection = await this.backend.inspect()
    return inspection.runs.find((run) => run.id === runId)
  }

  /**
   * Lets time pass until every run is finished or waits for something
   * outside, or the time is up.
   */
  async settle(maxMs = 30_000) {
    await this.until(
      async () => {
        const { runs } = await this.backend.inspect()
        return runs.every(
          (run) =>
            isFinalRunStatus(run.status) ||
            (run.status === "waiting" &&
              !run.lease &&
              run.steps.some(
                (step) =>
                  this.#waitsOutside(step) && !finishedChild(runs, run, step)
              ))
        )
      },
      { maxMs }
    ).catch(() => undefined)
  }

  #waitsOutside(step: StepRecord) {
    return (
      step.status === "waiting" &&
      (!step.owner || this.live.some((instance) => instance.id === step.owner))
    )
  }

  /**
   * Liveness (every unfinished run has a live lease, a resume or retry timer,
   * or a step that waits for something outside) and step accounting (every
   * step that started was succeeded, re-run, or compensated).
   */
  async violations(
    options: { manualRetrySteps?: string[] } = {}
  ): Promise<string[]> {
    const { now, runs, timers } = await this.backend.inspect()
    const problems: string[] = []
    const live = new Set(this.live.map((instance) => instance.id))
    const manual = new Set(options.manualRetrySteps ?? [])

    for (const run of runs) {
      if (isFinalRunStatus(run.status)) {
        continue
      }
      const leased =
        !!run.lease && run.lease.expiresAt > now && live.has(run.lease.owner)
      const timed = timers.some(
        (timer) =>
          timer.runId === run.id &&
          (timer.kind === "resume" || timer.kind === "retry")
      )
      const waits = run.steps.some(
        (step) =>
          (this.#waitsOutside(step) && !finishedChild(runs, run, step)) ||
          (step.status === "retry_scheduled" && manual.has(step.stepId))
      )
      if (!leased && !timed && !waits) {
        problems.push(
          `run ${run.id} is ${run.status} with no live lease, timer or outside wait (steps: ${describeSteps(run)})`
        )
      }
    }

    for (const run of runs) {
      const started = new Set(
        this.journal
          .filter(
            (entry) =>
              entry.runId === run.id &&
              entry.action === "invoke" &&
              entry.phase === "start"
          )
          .map((entry) => entry.stepId)
      )
      for (const stepId of started) {
        const step = run.steps.find((s) => s.stepId === stepId)
        const status = step?.status
        if (run.status === "succeeded") {
          if (
            status !== "succeeded" &&
            status !== "skipped" &&
            status !== "failed" &&
            status !== "timed_out"
          ) {
            problems.push(
              `step ${stepId} of succeeded run ${run.id} is ${status}`
            )
          }
        } else if (
          run.status === "compensated" ||
          run.status === "cancelled" ||
          run.status === "failed"
        ) {
          if (status !== "compensated" && status !== "compensation_failed") {
            problems.push(
              `step ${stepId} of ${run.status} run ${run.id} started but is ${status}, not compensated`
            )
          }
        }
      }
    }
    return problems
  }

  async close() {
    for (const instance of this.instances) {
      instance.crash()
    }
    await this.backend.close?.()
  }
}

/**
 * A step that waits for a child run that already finished waits for nothing.
 */
function finishedChild(runs: InspectedRun[], run: RunRecord, step: StepRecord) {
  return runs.some(
    (child) =>
      child.parentRunId === run.id &&
      child.parentStepId === step.stepId &&
      !!child.completesParentStep &&
      isFinalRunStatus(child.status)
  )
}

function describeSteps(run: InspectedRun) {
  return run.steps
    .map((step) => `${step.stepId}=${step.status}#${step.attempt}`)
    .join(", ")
}

/**
 * A promise a test resolves or rejects when it wants a handler to finish.
 */
export class Gate<T = unknown> {
  promise: Promise<T>
  resolve!: (value: T) => void
  reject!: (error: unknown) => void
  opened = false

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = (value) => {
        this.opened = true
        resolve(value)
      }
      this.reject = (error) => {
        this.opened = true
        reject(error)
      }
    })
  }
}

/**
 * Real waiting, for backends whose clock the test cannot move.
 */
export async function realAdvance(ms: number) {
  await wait(ms)
}
