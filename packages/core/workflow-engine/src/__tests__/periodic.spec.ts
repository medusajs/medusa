import { PeriodicTask, PeriodicTasks } from "../recovery/periodic"
import { FakeClock, flushPromises } from "./__fixtures__/testing"

const MINUTE = 60_000
const HOUR = 60 * MINUTE

describe("PeriodicTasks", () => {
  let clock: FakeClock
  let runs: Record<string, number>
  let tasks: PeriodicTasks

  const task = (name: string, whenActive = false): PeriodicTask => ({
    name,
    everyMs: 30 * MINUTE,
    whenActive,
    run: async () => {
      runs[name] = (runs[name] ?? 0) + 1
    },
  })

  beforeEach(() => {
    clock = new FakeClock()
    runs = {}
  })

  afterEach(async () => {
    await tasks.stop()
  })

  it("runs every task on its interval when not quiet", async () => {
    tasks = new PeriodicTasks(clock, () => {})
    tasks.start([task("retention", true)])
    await clock.advance(0)
    await clock.advance(30 * MINUTE)
    await flushPromises()

    expect(runs.retention).toBe(2)
  })

  describe("quiet", () => {
    beforeEach(() => {
      tasks = new PeriodicTasks(clock, () => {}, {
        quiet: { maxIdleMs: 12 * HOUR },
      })
    })

    it("holds a task that comes due while the store is idle until the next activity", async () => {
      tasks.start([task("retention", true), task("reaper")])
      await clock.advance(0)
      await flushPromises()
      expect(runs).toEqual({ retention: 1, reaper: 1 })

      await clock.advance(30 * MINUTE)
      await flushPromises()
      expect(runs).toEqual({ retention: 1, reaper: 2 })

      await clock.advance(2 * HOUR)
      await flushPromises()
      expect(runs.retention).toBe(1)

      tasks.activity()
      await clock.advance(0)
      await flushPromises()
      expect(runs.retention).toBe(2)
    })

    it("runs a task that comes due within a minute of activity", async () => {
      tasks.start([task("retention", true)])
      await clock.advance(0)
      await flushPromises()

      await clock.advance(30 * MINUTE - 30_000)
      tasks.activity()
      await clock.advance(30_000)
      await flushPromises()

      expect(runs.retention).toBe(2)
    })

    it("runs a held task once it has gone the longest idle time without running", async () => {
      tasks.start([task("retention", true)])
      await clock.advance(0)
      await flushPromises()

      await clock.advance(12 * HOUR - 1)
      await flushPromises()
      expect(runs.retention).toBe(1)

      await clock.advance(1)
      await flushPromises()
      expect(runs.retention).toBe(2)
    })
  })
})
