import { Clock, PollingLoop, PollingLoopOptions } from ".."

/**
 * A clock whose timers fire only when the test advances it.
 */
function fakeClock() {
  let now = 0
  let nextId = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const clock: Clock & {
    advance(ms: number): void
    pending(): number[]
  } = {
    now: () => now,
    setTimeout(fn, ms) {
      const id = ++nextId
      timers.set(id, { at: now + Math.max(ms, 0), fn })
      return id
    },
    clearTimeout(handle) {
      timers.delete(handle as number)
    },
    advance(ms) {
      now += ms
      for (const [id, timer] of [...timers].sort(
        ([, a], [, b]) => a.at - b.at
      )) {
        if (timer.at <= now && timers.delete(id)) {
          timer.fn()
        }
      }
    },
    pending: () => [...timers.values()].map((timer) => timer.at - now),
  }
  return clock
}

// Lets the loop run its claims, which it separates with `setImmediate`.
async function settle() {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}

function loop(options: Partial<PollingLoopOptions> & { due?: number[] }) {
  const due = options.due ?? []
  const claims: number[] = []
  const clock = fakeClock()
  const instance = new PollingLoop({
    clock,
    pollIntervalMs: () => 60_000,
    capacity: () => 10,
    nextDueAt: async () => null,
    onError: () => undefined,
    async claim(limit, track) {
      claims.push(limit)
      const claimed = due.splice(0, Math.min(limit, 3))
      for (const item of claimed) {
        track(Promise.resolve(), `item ${item}`)
      }
      return claimed.length
    },
    ...options,
  })
  return { instance, claims, due, clock }
}

describe("PollingLoop", () => {
  it("claims until nothing is due, then sleeps", async () => {
    const { instance, claims, due } = loop({ due: [1, 2, 3, 4, 5, 6, 7] })
    instance.start()
    await settle()

    expect(due).toEqual([])
    const before = claims.length
    await settle()
    expect(claims.length).toBe(before)
    await instance.stop()
  })

  it("claims again when woken", async () => {
    const { instance, claims, due } = loop({})
    instance.start()
    await settle()
    const before = claims.length

    due.push(1)
    instance.wake()
    await settle()

    expect(claims.length).toBeGreaterThan(before)
    expect(due).toEqual([])
    await instance.stop()
  })

  it("claims at a hinted time", async () => {
    const { instance, claims, clock } = loop({})
    instance.start()
    await settle()

    instance.wakeAt(new Date(clock.now() + 30))
    await settle()
    const before = claims.length

    clock.advance(29)
    await settle()
    expect(claims.length).toBe(before)

    clock.advance(1)
    await settle()
    expect(claims.length).toBe(before + 1)
    await instance.stop()
  })

  it("checks an item that is due but was not claimed again after a second", async () => {
    const { instance, clock } = loop({
      nextDueAt: async () => new Date(clock.now() - 1),
    })
    instance.start()
    await settle()

    expect(clock.pending()).toEqual([1_000])
    await instance.stop()
  })

  it("retries a failed pass with a backoff, not at the next poll", async () => {
    let failing = true
    const attempts: number[] = []
    const { instance, clock } = loop({
      async claim() {
        attempts.push(clock.now())
        if (failing) {
          throw new Error("connection lost")
        }
        return 0
      },
    })
    instance.start()
    await settle()
    expect(clock.pending()).toEqual([1_000])

    clock.advance(1_000)
    await settle()
    expect(clock.pending()).toEqual([2_000])

    failing = false
    clock.advance(2_000)
    await settle()
    expect(attempts).toEqual([0, 1_000, 3_000])
    expect(clock.pending()[0]).toBeGreaterThan(40_000)

    failing = true
    instance.wake()
    await settle()
    expect(clock.pending()).toEqual([1_000])
    await instance.stop()
  })

  it("retries soon when it can't read when the next item is due", async () => {
    const { instance, clock } = loop({
      nextDueAt: async () => {
        throw new Error("connection lost")
      },
    })
    instance.start()
    await settle()

    expect(clock.pending()).toEqual([1_000])
    await instance.stop()
  })

  it("does not claim beyond capacity, counting items in flight", async () => {
    const limits: number[] = []
    const { instance } = loop({
      capacity: () => 2,
      async claim(limit, track) {
        limits.push(limit)
        track(new Promise<void>(() => {}), "stuck")
        return 1
      },
    })
    instance.start()
    await settle()

    expect(limits).toEqual([2, 1])
    expect(instance.inflight).toBe(2)
    await instance.stop(0)
  })

  it("waits at most the grace period for items in flight", async () => {
    const { instance, clock } = loop({
      async claim(_limit, track) {
        track(new Promise<void>(() => {}), "stuck")
        return 0
      },
    })
    instance.start()
    await settle()

    let stopped = false
    const stopping = instance.stop(50).then(() => {
      stopped = true
    })
    await settle()
    clock.advance(49)
    await settle()
    expect(stopped).toBe(false)

    clock.advance(1)
    await stopping
    expect(stopped).toBe(true)
  })
})
