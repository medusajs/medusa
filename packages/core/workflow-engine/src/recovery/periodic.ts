import { Clock, jittered } from "../runtime/clock"

export interface PeriodicTask {
  name: string
  everyMs: number
  run(): Promise<unknown>
  /**
   * With `PeriodicTasksOptions.quiet`, the task runs only while the store is
   * in use: when it comes due with no store activity in the last minute, it
   * waits for the next activity, or for `quiet.maxIdleMs` since it last ran.
   */
  whenActive?: boolean
}

export interface PeriodicTasksOptions {
  quiet?: { maxIdleMs: number }
}

const PERIOD_JITTER = 0.1
// Activity this recent means the database is still awake.
const ACTIVE_WITHIN_MS = 60_000

/**
 * Runs tasks on fixed intervals, each up to 10% shorter. A run never overlaps the previous run of the
 * same task.
 */
export class PeriodicTasks {
  #handles = new Map<string, unknown>()
  #running = new Map<string, Promise<unknown>>()
  #stopped = true
  #lastActivity: number | undefined
  #lastRun = new Map<string, number>()
  // Quiet tasks that came due while the store was idle.
  #waiting = new Map<string, PeriodicTask>()

  constructor(
    private readonly clock: Clock,
    private readonly onError: (message: string, error: unknown) => void,
    private readonly options: PeriodicTasksOptions = {}
  ) {}

  start(tasks: PeriodicTask[]) {
    this.#stopped = false
    for (const task of tasks) {
      this.#schedule(task, 0)
    }
  }

  async stop() {
    this.#stopped = true
    for (const handle of this.#handles.values()) {
      this.clock.clearTimeout(handle)
    }
    this.#handles.clear()
    this.#waiting.clear()
    await Promise.allSettled([...this.#running.values()])
  }

  /**
   * Records that the store was used, and runs the quiet tasks waiting for it.
   */
  activity() {
    this.#lastActivity = this.clock.now()
    if (!this.#waiting.size || this.#stopped) {
      return
    }
    const waiting = [...this.#waiting.values()]
    this.#waiting.clear()
    for (const task of waiting) {
      this.#clearHandle(task)
      this.#schedule(task, 0)
    }
  }

  #schedule(task: PeriodicTask, delay: number) {
    if (this.#stopped) {
      return
    }
    const handle = this.clock.setTimeout(() => {
      this.#handles.delete(task.name)
      if (this.#mustWait(task)) {
        this.#wait(task)
        return
      }
      this.#run(task)
    }, delay)
    ;(handle as { unref?: () => void })?.unref?.()
    this.#handles.set(task.name, handle)
  }

  #run(task: PeriodicTask) {
    this.#lastRun.set(task.name, this.clock.now())
    const running = task
      .run()
      .catch((error) =>
        this.onError(`Periodic task "${task.name}" failed`, error)
      )
      .finally(() => {
        this.#running.delete(task.name)
        this.#schedule(task, jittered(task.everyMs, PERIOD_JITTER))
      })
    this.#running.set(task.name, running)
  }

  #mustWait(task: PeriodicTask) {
    const quiet = this.options.quiet
    if (!quiet || !task.whenActive) {
      return false
    }
    const now = this.clock.now()
    const lastRun = this.#lastRun.get(task.name)
    if (lastRun === undefined || now - lastRun >= quiet.maxIdleMs) {
      return false
    }
    return (
      this.#lastActivity === undefined ||
      now - this.#lastActivity > ACTIVE_WITHIN_MS
    )
  }

  /**
   * Waits for store activity, or until the task has gone `maxIdleMs` without
   * running.
   */
  #wait(task: PeriodicTask) {
    this.#waiting.set(task.name, task)
    const lastRun = this.#lastRun.get(task.name) ?? this.clock.now()
    const remaining = lastRun + this.options.quiet!.maxIdleMs - this.clock.now()
    const handle = this.clock.setTimeout(
      () => {
        this.#handles.delete(task.name)
        if (this.#waiting.delete(task.name)) {
          this.#run(task)
        }
      },
      Math.max(remaining, 0)
    )
    ;(handle as { unref?: () => void })?.unref?.()
    this.#handles.set(task.name, handle)
  }

  #clearHandle(task: PeriodicTask) {
    const handle = this.#handles.get(task.name)
    if (handle !== undefined) {
      this.clock.clearTimeout(handle)
      this.#handles.delete(task.name)
    }
  }
}
