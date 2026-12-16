import { systemClock } from "../runtime/clock"
import { Dispatcher, DispatcherOptions } from "../scheduling/dispatcher"
import { TimerRecord } from "../store/store"

function dispatcher({
  capacity,
  dueTimers,
  handlersSettle = false,
}: {
  capacity: number
  dueTimers: number
  handlersSettle?: boolean
}) {
  const timerLimits: number[] = []
  const scheduleLimits: number[] = []
  let timers = Array.from(
    { length: dueTimers },
    (_, i) => ({ id: `timer-${i}` }) as TimerRecord
  )
  const store = {
    async claimDueTimers(_owner: string, limit: number) {
      timerLimits.push(limit)
      const claimed = timers.slice(0, limit)
      timers = timers.slice(limit)
      return claimed
    },
    async claimDueSchedules(_owner: string, limit: number) {
      scheduleLimits.push(limit)
      return []
    },
  } as unknown as DispatcherOptions["store"]

  const instance = new Dispatcher({
    store,
    clock: systemClock,
    owner: "owner",
    pollIntervalMs: () => 60_000,
    batchSize: 10,
    claimMs: 30_000,
    mismatchGraceMs: 0,
    capacity: () => capacity,
    known: () => [{ workflowId: "wf", hash: "hash" }],
    loadable: () => [],
    scheduledWorkflows: () => ["scheduled"],
    // Unless they settle, claimed timers keep their capacity.
    onTimer: () =>
      handlersSettle ? Promise.resolve() : new Promise<void>(() => {}),
    onSchedule: () =>
      handlersSettle ? Promise.resolve() : new Promise<void>(() => {}),
    onError: () => {},
  })
  return { instance, timerLimits, scheduleLimits }
}

async function claimOnce(instance: Dispatcher) {
  instance.start()
  await new Promise((resolve) => setImmediate(resolve))
  await instance.stop(0)
}

describe("Dispatcher", () => {
  it("claims schedules only up to the capacity the claimed timers left", async () => {
    const { instance, timerLimits, scheduleLimits } = dispatcher({
      capacity: 3,
      dueTimers: 2,
    })

    await claimOnce(instance)

    expect(timerLimits[0]).toBe(3)
    expect(scheduleLimits[0]).toBe(1)
  })

  it("does not claim schedules when the timers used all the capacity", async () => {
    const { instance, scheduleLimits } = dispatcher({
      capacity: 2,
      dueTimers: 2,
    })

    await claimOnce(instance)

    expect(scheduleLimits).toEqual([])
  })

  it("claims schedules first every other pass, so a timer backlog does not starve them", async () => {
    const { instance, timerLimits, scheduleLimits } = dispatcher({
      capacity: 3,
      dueTimers: 1_000,
      handlersSettle: true,
    })

    instance.start()
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setImmediate(resolve))
    }
    await instance.stop(0)

    expect(timerLimits.length).toBeGreaterThan(1)
    expect(scheduleLimits).toContain(3)
  })
})
