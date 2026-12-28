import { createOutbox, Outbox } from "../outbox/outbox"
import { PeriodicTask } from "../recovery/periodic"
import { MemoryStore } from "../store/memory/memory-store"

const MINUTE = 60_000
const HOUR = 60 * MINUTE

describe("quiet outbox", () => {
  let now: number
  let store: MemoryStore
  let claims: number
  let failPublish: boolean
  let outbox: Outbox
  let republish: PeriodicTask

  beforeEach(() => {
    now = Date.UTC(2026, 0, 1)
    jest.spyOn(Date, "now").mockImplementation(() => now)
    store = new MemoryStore()
    claims = 0
    const claimOutbox = store.claimOutbox.bind(store)
    store.claimOutbox = (...args) => {
      claims++
      return claimOutbox(...args)
    }
    failPublish = false
    outbox = createOutbox(store, {
      publish: async () => {
        if (failPublish) {
          throw new Error("transport down")
        }
      },
      groupOf: () => undefined,
      releases: () => true,
      quiet: true,
      logger: { warn: () => {} },
    })
    republish = outbox.periodicTasks()[0]
  })

  afterEach(async () => {
    await outbox.shutdown()
    jest.restoreAllMocks()
  })

  const stageReady = async (groupId: string) => {
    await store.stageOutbox([
      {
        id: `row_${groupId}`,
        groupId,
        runId: "run_1",
        stepId: null,
        attempt: null,
        messages: [{ name: "order.placed" }],
      },
    ])
  }

  it("republishes for a while after boot, then stops using the store", async () => {
    await republish.run()
    expect(claims).toBe(1)

    now += 10 * MINUTE + 10_000
    await republish.run()
    expect(claims).toBe(1)
  })

  it("republishes again after a failed publish", async () => {
    now += 11 * MINUTE
    await stageReady("g1")
    failPublish = true
    await outbox.release("g1").catch(() => {})
    const afterRelease = claims

    now += 5 * MINUTE
    await republish.run()
    expect(claims).toBe(afterRelease + 1)
  })

  it("republishes once per safety interval when nothing failed", async () => {
    await republish.run()
    now += 11 * MINUTE
    await republish.run()
    expect(claims).toBe(1)

    now += 12 * HOUR
    await republish.run()
    expect(claims).toBe(2)
  })
})
