import { Clock, jittered, waitAtMost } from "./clock"
import { retryDelayMs } from "./retry"

// How soon an item that is due but was not claimed is checked again.
const DUE_RETRY_MS = 1000
// After an error the poll interval, which may be hours, is not waited out: work
// may be due, and whatever announced it won't do so again.
const ERROR_RETRY = { baseDelayMs: 1000, maxDelayMs: 60_000 }
// Polls are up to this much shorter than the interval, so instances that
// started together do not poll at once.
const POLL_JITTER = 0.2
// Bounds the wake-up times kept; the latest ones are dropped first and caught
// by polling.
const MAX_HINTS = 1000

export interface PollingLoopOptions {
  clock: Clock
  pollIntervalMs: () => number
  /**
   * How many more items this instance may take on, before counting the ones
   * the loop is handling.
   */
  capacity(): number
  /**
   * Claims at most `limit` due items, hands each one's handling to `track`,
   * and returns how many it claimed.
   */
  claim(
    limit: number,
    track: (task: Promise<void>, description: string) => void
  ): Promise<number>
  /**
   * When the next item is due, asked before every sleep while there is
   * capacity. Null when nothing is known to be due.
   */
  nextDueAt(): Promise<Date | null>
  onError(message: string, error: unknown): void
}

/**
 * Claims due work until there is none, then sleeps until the poll interval
 * passes, the next item is due, a `wakeAt` time comes, or `wake` is called.
 * A pass that failed is retried sooner, with a backoff.
 */
export class PollingLoop {
  #running = false
  #loop: Promise<void> | undefined
  #inflight = new Set<Promise<void>>()
  #wake: (() => void) | undefined
  #woken = false
  // Times at which work is known to become due, earliest first, and when the
  // current sleep ends.
  #hints: number[] = []
  #sleepUntil: number | undefined
  #failed = false
  // Passes in a row that failed.
  #failures = 0

  constructor(private readonly options: PollingLoopOptions) {}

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
   * Stops claiming, and waits for the items it handed out, for at most
   * `timeoutMs`: a handler that never returns must not keep the instance from
   * shutting down.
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
   * Makes the loop check for due work at the given time, rather than at its
   * next poll.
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
      this.#failed = false
      let claimed = 0
      try {
        claimed = await this.#claim()
      } catch (error) {
        this.#failed = true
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
    const capacity = this.options.capacity() - this.#inflight.size
    if (capacity <= 0) {
      return 0
    }
    return this.options.claim(capacity, (task, description) =>
      this.#track(task, description)
    )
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

  /**
   * An item due in the future shortens the sleep to when it is due. One that
   * is already due but was not claimed (it came due after the claim, the
   * store's clock is behind ours, or the claim skips it for now) is checked
   * again after `DUE_RETRY_MS`, not at once, so the loop does not spin, and
   * not only at the next poll, which may be hours away.
   */
  async #sleep() {
    const { clock } = this.options
    let delay = jittered(this.options.pollIntervalMs(), POLL_JITTER)
    const capacity = this.options.capacity() - this.#inflight.size
    const next =
      capacity > 0
        ? await this.options.nextDueAt().catch((error) => {
            this.#failed = true
            this.options.onError(
              "Failed to read when the next item is due",
              error
            )
            return null
          })
        : null
    if (next) {
      const until = next.getTime() - clock.now()
      delay = Math.min(delay, until > 0 ? until : DUE_RETRY_MS)
    }
    if (this.#failed) {
      delay = Math.min(delay, retryDelayMs(ERROR_RETRY, this.#failures++))
    } else {
      this.#failures = 0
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
