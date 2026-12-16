import { Clock, jittered } from "../runtime/clock"

export interface PeriodicTask {
  name: string
  everyMs: number
  run(): Promise<unknown>
  /**
   * With `PeriodicTasksOptions.quiet`, the task skips the turns on which the
   * store had no activity in the last minute, until it has gone
   * `quiet.maxIdleMs` without running.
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
    await Promise.allSettled([...this.#running.values()])
  }

  /**
   * Records that the store was used.
   */
  activity() {
    this.#lastActivity = this.clock.now()
  }

  #schedule(task: PeriodicTask, delay: number) {
    if (this.#stopped) {
      return
    }
    const handle = this.clock.setTimeout(() => {
      this.#handles.delete(task.name)
      if (this.#skips(task)) {
        this.#schedule(task, jittered(task.everyMs, PERIOD_JITTER))
        return
      }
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
    }, delay)
    ;(handle as { unref?: () => void })?.unref?.()
    this.#handles.set(task.name, handle)
  }

  #skips(task: PeriodicTask) {
    const quiet = this.options.quiet
    const lastRun = this.#lastRun.get(task.name)
    if (!quiet || !task.whenActive || lastRun === undefined) {
      return false
    }
    const now = this.clock.now()
    return (
      now - lastRun < quiet.maxIdleMs &&
      (this.#lastActivity === undefined ||
        now - this.#lastActivity > ACTIVE_WITHIN_MS)
    )
  }
}
