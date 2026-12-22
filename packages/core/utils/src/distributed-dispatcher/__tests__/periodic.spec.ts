import { PeriodicTask, PeriodicTasks } from ".."
import { FakeClock, flushPromises } from "../__fixtures__/fake-clock"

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

  it("does not start a task again while its previous run is going", async () => {
    let finish!: () => void
    let started = 0
    tasks = new PeriodicTasks(clock, () => {})
    tasks.start([
      {
        name: "slow",
        everyMs: 30 * MINUTE,
        run: () => {
          started++
          return new Promise<void>((resolve) => (finish = resolve))
        },
      },
    ])
    await clock.advance(0)
    await clock.advance(2 * HOUR)
    expect(started).toBe(1)

    finish()
    await flushPromises()
    await clock.advance(30 * MINUTE)
    expect(started).toBe(2)
    finish()
  })

  describe("quiet", () => {
    beforeEach(() => {
      tasks = new PeriodicTasks(clock, () => {}, {
        quiet: { maxIdleMs: 12 * HOUR },
      })
    })

    it("skips a turn that comes due while the store is idle", async () => {
      tasks.start([task("retention", true), task("reaper")])
      await clock.advance(0)
      await flushPromises()
      expect(runs).toEqual({ retention: 1, reaper: 1 })

      await clock.advance(30 * MINUTE)
      await flushPromises()
      expect(runs).toEqual({ retention: 1, reaper: 2 })
    })

    it("runs a task that comes due within a minute of activity", async () => {
      tasks.start([task("retention", true)])
      await clock.advance(0)
      await flushPromises()

      for (let elapsed = 0; elapsed < 30 * MINUTE; elapsed += 30_000) {
        tasks.activity()
        await clock.advance(30_000)
      }
      await flushPromises()

      expect(runs.retention).toBe(2)
    })

    it("runs a task on its first turn after the longest idle time without running", async () => {
      tasks.start([task("retention", true)])
      await clock.advance(0)
      await flushPromises()

      await clock.advance(11 * HOUR)
      await flushPromises()
      expect(runs.retention).toBe(1)

      await clock.advance(HOUR + 30 * MINUTE)
      await flushPromises()
      expect(runs.retention).toBe(2)
    })
  })
})
