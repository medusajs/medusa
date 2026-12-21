import { Clock, jittered, waitAtMost } from "../runtime/clock"
import { ClaimedSchedule, Store, TimerRecord } from "../store/store"

// Polls are up to this much shorter than the interval, so instances that
// started together do not poll at once.
const DUE_RETRY_MS = 1000
const POLL_JITTER = 0.2
// Bounds the wake-up times kept; the latest ones are dropped first and caught
// by polling.
const MAX_HINTS = 1000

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
  #running = false
  #loop: Promise<void> | undefined
  #inflight = new Set<Promise<void>>()
  #wake: (() => void) | undefined
  #woken = false
  #timersFirst = false
  // Times at which work is known to become due, earliest first, and when the
  // current sleep ends.
  #hints: number[] = []
  #sleepUntil: number | undefined

  constructor(private readonly options: DispatcherOptions) {}

  get inflight() {
    return this.#inflight.size
  }

  start() {
    if (this.#running) {
      return
    }
    this.#running = true
    this.#loop = this.#run()
  }

  /**
   * Stops claiming, and waits for the timers and schedules it handed out, for
   * at most `timeoutMs`: a handler that never returns must not keep the
   * instance from shutting down.
   */
  async stop(timeoutMs = Infinity) {
    this.#running = false
    this.wake()
    await this.#loop
    if (this.#inflight.size && timeoutMs > 0) {
      await waitAtMost(
        this.options.clock,
        Promise.allSettled([...this.#inflight]),
        timeoutMs
      )
    }
  }

  wake() {
    this.#woken = true
    this.#wake?.()
  }

  /**
   * Makes the dispatcher check for due work at the given time, rather than at
   * its next poll.
   */
  wakeAt(at: Date) {
    const time = at.getTime()
    const index = this.#hints.findIndex((hint) => hint >= time)
    if (this.#hints[index] !== time) {
      this.#hints.splice(index === -1 ? this.#hints.length : index, 0, time)
      this.#hints.length = Math.min(this.#hints.length, MAX_HINTS)
    }
    if (this.#sleepUntil !== undefined && time < this.#sleepUntil) {
      this.#wake?.()
    }
  }

  async #run() {
    while (this.#running) {
      this.#woken = false
      let claimed = 0
      try {
        claimed = await this.#claim()
      } catch (error) {
        this.options.onError("Failed to claim due work", error)
      }
      if (!this.#running) {
        break
      }
      if (claimed === 0 && !this.#woken) {
        await this.#sleep()
      } else {
        await new Promise((resolve) => setImmediate(resolve))
      }
    }
  }

  async #claim(): Promise<number> {
    const {
      store,
      owner,
      batchSize,
      claimMs,
      ownerTimeoutMs,
      mismatchGraceMs,
    } = this.options
    const capacity = this.options.capacity() - this.#inflight.size
    if (capacity <= 0) {
      return 0
    }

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
        this.#track(this.options.onTimer(timer), `timer ${timer.id}`)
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
        this.#track(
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

  #track(task: Promise<void>, description: string) {
    const tracked = task
      .catch((error) =>
        this.options.onError(`Failed to handle ${description}`, error)
      )
      .finally(() => {
        this.#inflight.delete(tracked)
        this.wake()
      })
    this.#inflight.add(tracked)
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

  /**
   * A timer due in the future shortens the sleep to when it is due. One that
   * is already due but was not claimed (it came due after the claim, the
   * store's clock is behind ours, or its definition is still in its grace)
   * is checked again after `DUE_RETRY_MS`, not at once, so the loop does not
   * spin, and not only at the next poll, which may be hours away.
   */
  async #sleep() {
    const { clock } = this.options
    let delay = jittered(this.options.pollIntervalMs(), POLL_JITTER)
    const capacity = this.options.capacity() - this.#inflight.size
    const next =
      capacity > 0
        ? await this.#nextDue().catch((error) => {
            // The poll interval still applies.
            this.options.onError("Failed to read the next due timer", error)
            return null
          })
        : null
    if (next) {
      const until = next.getTime() - clock.now()
      delay = Math.min(delay, until > 0 ? until : DUE_RETRY_MS)
    }
    const now = clock.now()
    while (this.#hints.length && this.#hints[0] <= now) {
      this.#hints.shift()
    }
    if (this.#hints.length) {
      delay = Math.min(delay, this.#hints[0] - now)
    }
    this.#sleepUntil = clock.now() + delay

    await new Promise<void>((resolve) => {
      const handle = clock.setTimeout(() => {
        this.#wake = undefined
        this.#sleepUntil = undefined
        resolve()
      }, delay)
      this.#wake = () => {
        clock.clearTimeout(handle)
        this.#wake = undefined
        this.#sleepUntil = undefined
        resolve()
      }
      if (this.#woken || !this.#running) {
        this.#wake()
      }
    })
  }
}
