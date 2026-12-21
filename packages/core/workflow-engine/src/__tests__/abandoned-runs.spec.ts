import { defineWorkflow } from "../definition/builder"
import { createEngine, Engine } from "../engine"
import { MemoryStore } from "../store/memory/memory-store"
import { FakeClock, flushPromises } from "./__fixtures__/testing"

const HOUR = 60 * 60_000

const engines: Engine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((e) => e.shutdown({ graceMs: 0 })))
})

describe("runs abandoned without recovery", () => {
  const compensateReserve = jest.fn()
  const checkout = () =>
    defineWorkflow({
      id: "checkout",
      steps: [
        {
          id: "reserve",
          invoke: async () => "reserved",
          compensate: async (input) => {
            compensateReserve(input)
          },
        },
        { id: "charge", invoke: async () => "charged" },
      ],
      options: { retentionTimeMs: 7 * 24 * HOUR },
    })

  /**
   * A run another instance was driving when it stopped: `reserve` done,
   * `charge` started, and its lease left to expire.
   */
  const abandoned = async (store: MemoryStore, hash: string) => {
    const created = await store.createRun(
      {
        id: "run_checkout",
        workflowId: "checkout",
        transactionId: "t",
        status: "running",
        durability: "full",
        definitionHash: hash,
        input: {},
        context: {},
        metadata: {},
        errors: [],
        flags: {},
        idempotent: false,
        retentionMs: 7 * 24 * HOUR,
      },
      { unique: true, idempotent: false },
      { owner: "stopped", ttlMs: 24 * HOUR }
    )
    const lease = (created as { lease: any }).lease
    await store.commit(lease, {
      steps: [
        {
          stepId: "reserve",
          status: "succeeded",
          attempt: 1,
          output: "reserved",
          compensateInput: "reserved",
        },
        { stepId: "charge", status: "running", attempt: 1 },
      ],
    })
    return "run_checkout"
  }

  it("cancels and compensates a run once its lease has expired", async () => {
    compensateReserve.mockClear()
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = createEngine({
      clock,
      store,
      pollIntervalMs: 6 * HOUR,
      logger: { error: jest.fn(), warn: jest.fn() },
    })
    engines.push(instance)
    const compiled = instance.register(checkout())
    const runId = await abandoned(store, compiled.hash)

    await instance.boot()
    await clock.advance(23 * HOUR)
    await flushPromises(50)
    expect((await store.loadRun(runId))!.status).toBe("running")

    await clock.advance(2 * HOUR)
    await flushPromises(50)
    expect((await store.loadRun(runId))!.status).toBe("cancelled")
    expect(compensateReserve).toHaveBeenCalledWith("reserved")
  })
})
