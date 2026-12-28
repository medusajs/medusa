import { PollingLoop } from "@medusajs/utils/distributed-dispatcher"
import { Clock } from "../runtime/clock"
import { ClaimedSchedule, Store, TimerRecord } from "../store/store"

export interface DispatcherOptions {
  store: Store
  clock: Clock
  owner: string
  pollIntervalMs: () => number
  batchSize: number
  claimMs: number
  /**
   * When set, a timer claimed by an instance that stopped heartbeating for
   * this long is claimed again.
   */
  ownerTimeoutMs?: number
  mismatchGraceMs: number
  /**
   * How many more runs this instance may take on.
   */
  capacity(): number
  known(): Array<{ workflowId: string; hash: string }>
  /**
   * Workflows this instance has not registered but can load.
   */
  loadable(): string[]
  scheduledWorkflows(): string[]
  /**
   * Asks the store when the next timer or schedule is due before every
   * sleep (`Store.nextWorkDueAt`), which costs a query, and sleeps until then.
   */
  lookAhead?: boolean
  onTimer(timer: TimerRecord): Promise<void>
  onSchedule(claimed: ClaimedSchedule): Promise<void>
  onError(message: string, error: unknown): void
}

/**
 * Claims due timers and schedules, one batch at a time, and hands them to the
 * engine. Idle, it waits for the poll interval or a wake-up.
 */
export class Dispatcher {
  #loop: PollingLoop
  #timersFirst = false

  constructor(private readonly options: DispatcherOptions) {
    this.#loop = new PollingLoop({
      clock: options.clock,
      pollIntervalMs: options.pollIntervalMs,
      capacity: options.capacity,
      claim: (capacity, track) => this.#claim(capacity, track),
      nextDueAt: () => this.#nextDue(),
      onError: options.onError,
    })
  }

  get inflight() {
    return this.#loop.inflight
  }

  start() {
    this.#loop.start()
  }

  /**
   * Stops claiming, and waits for the timers and schedules it handed out, for
   * at most `timeoutMs`: a handler that never returns must not keep the
   * instance from shutting down.
   */
  async stop(timeoutMs = Infinity) {
    await this.#loop.stop(timeoutMs)
  }

  wake() {
    this.#loop.wake()
  }

  /**
   * Makes the dispatcher check for due work at the given time, rather than at
   * its next poll.
   */
  wakeAt(at: Date) {
    this.#loop.wakeAt(at)
  }

  async #claim(
    capacity: number,
    track: (task: Promise<void>, description: string) => void
  ): Promise<number> {
    const {
      store,
      owner,
      batchSize,
      claimMs,
      ownerTimeoutMs,
      mismatchGraceMs,
    } = this.options

    const claimTimers = async (limit: number) => {
      const timers = await store.claimDueTimers(
        owner,
        limit,
        this.options.known(),
        {
          claimMs,
          ownerTimeoutMs,
          mismatchGraceMs,
          loadable: this.options.loadable(),
        }
      )
      for (const timer of timers) {
        track(this.options.onTimer(timer), `timer ${timer.id}`)
      }
      return timers.length
    }
    const claimSchedules = async (limit: number) => {
      const scheduled = this.options.scheduledWorkflows()
      if (!scheduled.length) {
        return 0
      }
      const schedules = await store.claimDueSchedules(
        owner,
        limit,
        scheduled,
        claimMs
      )
      for (const schedule of schedules) {
        track(
          this.options.onSchedule(schedule),
          `schedule ${schedule.schedule.workflowId}`
        )
      }
      return schedules.length
    }

    // Taking turns at being claimed first, neither a timer backlog nor due
    // schedules keep the other from the free capacity.
    this.#timersFirst = !this.#timersFirst
    const [first, second] = this.#timersFirst
      ? [claimTimers, claimSchedules]
      : [claimSchedules, claimTimers]
    const claimed = await first(Math.min(batchSize, capacity))
    const left = Math.min(batchSize, capacity - claimed)
    return claimed + (left > 0 ? await second(left) : 0)
  }

  async #nextDue(): Promise<Date | null> {
    const { store } = this.options
    const known = this.options.known()
    if (this.options.lookAhead && store.nextWorkDueAt) {
      return store.nextWorkDueAt({
        known,
        loadable: this.options.loadable(),
        mismatchGraceMs: this.options.mismatchGraceMs,
        scheduledWorkflowIds: this.options.scheduledWorkflows(),
      })
    }
    return (
      (await store.nextTimerDueAt?.(known.map((k) => k.workflowId))) ?? null
    )
  }
}
