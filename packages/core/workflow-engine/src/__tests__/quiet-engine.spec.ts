import { defineWorkflow, waitStep } from "../definition/builder"
import { createEngine, Engine, EngineConfig } from "../engine"
import { Notifier } from "../signals/notifier"
import { MemoryStore } from "../store/memory/memory-store"
import { FakeClock, flushPromises } from "./__fixtures__/testing"

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const engines: Engine[] = []

function engine(config: EngineConfig) {
  const instance = createEngine({
    logger: { error: jest.fn(), warn: jest.fn() },
    ...config,
  })
  engines.push(instance)
  return instance
}

afterEach(async () => {
  await Promise.all(engines.splice(0).map((e) => e.shutdown({ graceMs: 0 })))
})

function countingStore(clock: FakeClock) {
  const store = new MemoryStore({ clock })
  const counts = { claims: 0 }
  const claimDueTimers = store.claimDueTimers.bind(store)
  store.claimDueTimers = (...args) => {
    counts.claims++
    return claimDueTimers(...args)
  }
  return { store, counts }
}

/**
 * A notifier whose connection the test drops and restores.
 */
function switchableNotifier() {
  let connected = true
  const listeners = new Set<(connected: boolean) => void>()
  const notifier: Notifier = {
    publish: async () => {},
    subscribe: async () => async () => {},
    claimWake: async () => true,
    releaseWake: async () => {},
    connected: () => connected,
    onConnectionChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const set = (value: boolean) => {
    connected = value
    listeners.forEach((listener) => listener(value))
  }
  return { notifier, set }
}

describe("notifier connection", () => {
  it("polls at the fallback interval while disconnected and checks for work when it reconnects", async () => {
    const clock = new FakeClock()
    const { store, counts } = countingStore(clock)
    const { notifier, set } = switchableNotifier()
    const instance = engine({
      clock,
      store,
      notifier,
      pollIntervalMs: 6 * HOUR,
      fallbackPollIntervalMs: 30_000,
    })
    await instance.boot()
    await clock.advance(0)

    const idle = counts.claims
    await clock.advance(10 * MINUTE)
    expect(counts.claims).toBe(idle)

    set(false)
    await clock.advance(0)
    expect(counts.claims).toBe(idle + 1)
    await clock.advance(30_000)
    expect(counts.claims).toBe(idle + 2)

    set(true)
    await clock.advance(0)
    expect(counts.claims).toBe(idle + 3)
    await clock.advance(10 * MINUTE)
    expect(counts.claims).toBe(idle + 3)
  })

  it("keeps the default poll interval while disconnected without a fallback", async () => {
    const clock = new FakeClock()
    const { store, counts } = countingStore(clock)
    const { notifier, set } = switchableNotifier()
    const instance = engine({ clock, store, notifier })
    await instance.boot()
    await clock.advance(0)

    set(false)
    await clock.advance(0)
    const afterWake = counts.claims
    await clock.advance(20_000)
    expect(counts.claims).toBe(afterWake)
    await clock.advance(10_000)
    expect(counts.claims).toBe(afterWake + 1)
  })

  it("keeps the poll interval when no notifier is configured", async () => {
    const clock = new FakeClock()
    const { store, counts } = countingStore(clock)
    const instance = engine({
      clock,
      store,
      pollIntervalMs: 6 * HOUR,
      fallbackPollIntervalMs: 30_000,
    })
    await instance.boot()
    await clock.advance(0)

    const idle = counts.claims
    await clock.advance(HOUR)
    expect(counts.claims).toBe(idle)
  })
})

describe("look-ahead", () => {
  it("checks again soon for work that is due but was not claimed", async () => {
    const clock = new FakeClock()
    const { store, counts } = countingStore(clock)
    // A store whose clock is behind ours: due by ours, not yet by its own.
    store.nextWorkDueAt = async () => new Date(clock.now() - 1)
    const instance = engine({
      clock,
      store,
      pollIntervalMs: 6 * HOUR,
      quietWhenIdle: true,
    })
    instance.register(
      defineWorkflow({
        id: "timers",
        steps: [{ id: "a", invoke: async () => "a" }],
      })
    )
    await instance.boot()
    await clock.advance(0)

    const before = counts.claims
    await clock.advance(1000)
    expect(counts.claims).toBeGreaterThan(before)
  })
})

describe("polling while active", () => {
  it("polls as usual for a minute after work, then goes quiet again", async () => {
    const clock = new FakeClock()
    const { store, counts } = countingStore(clock)
    const instance = engine({
      clock,
      store,
      pollIntervalMs: 6 * HOUR,
      quietWhenIdle: true,
    })
    instance.register(
      defineWorkflow({
        id: "quick",
        steps: [{ id: "a", invoke: async () => "a" }],
      })
    )
    await instance.boot()
    await clock.advance(0)

    const idle = counts.claims
    await clock.advance(10 * MINUTE)
    expect(counts.claims).toBe(idle)

    await instance.start({ workflowId: "quick" })
    await clock.advance(0)
    const started = counts.claims
    expect(started).toBeGreaterThan(idle)
    await clock.advance(10_000)
    expect(counts.claims).toBeGreaterThanOrEqual(started + 8)

    await clock.advance(2 * MINUTE)
    const quiet = counts.claims
    await clock.advance(HOUR)
    expect(counts.claims).toBe(quiet)
  })
})

describe("handle poll interval", () => {
  it("finds a run another instance finished at the handle poll interval", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const config = {
      clock,
      store,
      pollIntervalMs: 6 * HOUR,
      handlePollIntervalMs: 1000,
    }
    const worker = engine(config)
    const server = engine({ ...config, mode: "server" })
    const workflow = () =>
      defineWorkflow({
        id: "confirm",
        steps: [
          {
            id: "confirm",
            invoke: async () => waitStep(),
            options: { async: true },
          },
        ],
        options: { retentionTimeMs: HOUR },
      })
    worker.register(workflow())
    server.register(workflow())

    const handle = await server.start({ workflowId: "confirm" })
    let finished = false
    handle.wait().then(
      () => (finished = true),
      () => {}
    )
    await flushPromises()

    await worker.completeStep(
      { runId: handle.runId, stepId: "confirm" },
      { output: "ok" }
    )
    await clock.advance(0)
    expect(finished).toBe(false)

    await clock.advance(1000)
    expect(finished).toBe(true)
  })
})
