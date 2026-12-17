import { setTimeout as wait } from "timers/promises"
import { PollingLoop, PollingLoopOptions, systemClock } from ".."

function loop(options: Partial<PollingLoopOptions> & { due?: number[] }) {
  const due = options.due ?? []
  const claims: number[] = []
  const instance = new PollingLoop({
    clock: systemClock,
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
  return { instance, claims, due }
}

describe("PollingLoop", () => {
  it("claims until nothing is due, then sleeps", async () => {
    const { instance, claims, due } = loop({ due: [1, 2, 3, 4, 5, 6, 7] })
    instance.start()
    await wait(20)

    expect(due).toEqual([])
    const before = claims.length
    await wait(20)
    expect(claims.length).toBe(before)
    await instance.stop()
  })

  it("claims again when woken", async () => {
    const { instance, claims, due } = loop({})
    instance.start()
    await wait(10)
    const before = claims.length

    due.push(1)
    instance.wake()
    await wait(10)

    expect(claims.length).toBeGreaterThan(before)
    expect(due).toEqual([])
    await instance.stop()
  })

  it("claims at a hinted time", async () => {
    const claimedAt: number[] = []
    const { instance } = loop({
      async claim() {
        claimedAt.push(Date.now())
        return 0
      },
    })
    instance.start()
    await wait(10)

    const at = Date.now() + 30
    instance.wakeAt(new Date(at))
    await wait(80)

    expect(claimedAt.some((time) => time >= at && time < at + 40)).toBe(true)
    await instance.stop()
  })

  it("does not claim beyond capacity, counting items in flight", async () => {
    const limits: number[] = []
    const instance = new PollingLoop({
      clock: systemClock,
      pollIntervalMs: () => 60_000,
      capacity: () => 2,
      nextDueAt: async () => null,
      onError: () => undefined,
      async claim(limit, track) {
        limits.push(limit)
        track(new Promise<void>(() => {}), "stuck")
        return 1
      },
    })
    instance.start()
    await wait(20)

    expect(limits).toEqual([2, 1])
    expect(instance.inflight).toBe(2)
    await instance.stop(0)
  })

  it("waits at most the grace period for items in flight", async () => {
    const { instance } = loop({
      due: [1],
      async claim(_limit, track) {
        track(new Promise<void>(() => {}), "stuck")
        return 0
      },
    })
    instance.start()
    await wait(10)

    const started = Date.now()
    await instance.stop(50)
    expect(Date.now() - started).toBeLessThan(1_000)
  })
})
