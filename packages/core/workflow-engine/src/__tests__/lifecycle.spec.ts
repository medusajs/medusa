import { AsyncLocalStorage } from "node:async_hooks"
import { setTimeout as wait } from "timers/promises"
import {
  defineWorkflow,
  skipStep,
  stepOutput,
  waitStep,
} from "../definition/builder"
import { createEngine, Engine, EngineConfig, RunHandle } from "../engine"
import {
  EngineStoppedError,
  RunInterruptedError,
  TransactionAlreadyStartedError,
} from "../errors"
import { retryTimer } from "../scheduling/timers"
import { createMemoryNotifier } from "../signals/memory"
import { Notifier, NotifierMessage } from "../signals/notifier"
import { MemoryStore } from "../store/memory/memory-store"
import { changesRun, RunChanges } from "../store/store"
import { collectEvents, FakeClock, flushPromises } from "./__fixtures__/testing"

const engines: Engine[] = []

function logger() {
  return { error: jest.fn(), warn: jest.fn() }
}

function engine(config: EngineConfig = {}) {
  const instance = createEngine({ logger: logger(), ...config })
  engines.push(instance)
  return instance
}

async function until(
  check: () => boolean | Promise<boolean>,
  timeoutMs = 3000
) {
  const start = Date.now()
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Condition not met in time")
    }
    await wait(10)
  }
}

function within(promise: Promise<RunHandle>, ms = 1000) {
  return Promise.race([promise, wait(ms).then(() => "timed out" as const)])
}

const waitingWorkflow = (id: string) =>
  defineWorkflow({
    id,
    steps: [
      {
        id: "confirm",
        invoke: async () => waitStep(),
        options: { async: true },
      },
    ],
    options: { retentionTimeMs: 60_000 },
    result: (ctx) => ctx.results.get("confirm"),
  })

afterEach(async () => {
  await Promise.all(engines.splice(0).map((e) => e.shutdown({ graceMs: 0 })))
})

describe("step timeouts", () => {
  it("fails a step permanently when its handler honours the timeout signal", async () => {
    let calls = 0
    const instance = engine()
    instance.register(
      defineWorkflow({
        id: "honours-timeout",
        steps: [
          {
            id: "slow",
            invoke: async (ctx) => {
              calls++
              if (ctx.signal.aborted) {
                throw new Error("aborted")
              }
              await new Promise((_, reject) =>
                ctx.signal.addEventListener("abort", () =>
                  reject(new Error("aborted"))
                )
              )
            },
            options: { timeoutMs: 5, maxRetries: 2 },
          },
        ],
      })
    )

    const handle = await instance.start({ workflowId: "honours-timeout" })

    expect(calls).toEqual(1)
    expect(handle.status).toEqual("compensated")
    expect((handle.errors[0].cause as Error).message).toContain("timed out")
  })

  it("compensates a timed out step once its handler returned, with its output", async () => {
    const events: string[] = []
    const instance = engine()
    instance.register(
      defineWorkflow({
        id: "ignores-timeout",
        steps: [
          {
            id: "slow",
            invoke: async () => {
              await wait(70)
              events.push("handler returned")
              return "reservation-1"
            },
            compensate: async (input) => {
              events.push(`compensated ${input}`)
            },
            options: { timeoutMs: 50 },
          },
        ],
      })
    )

    const handle = await instance.start({ workflowId: "ignores-timeout" })

    expect(handle.status).toEqual("compensated")
    expect(events).toEqual(["handler returned", "compensated reservation-1"])
  })
})

describe("runs failed on resume", () => {
  it("finishes an interrupted child like any other run", async () => {
    const store = new MemoryStore()
    const log = logger()
    const finished: Array<[string, string]> = []
    const instance = engine({
      store,
      logger: log,
      autoBoot: false,
      extensions: [
        {
          name: "observer",
          onRunFinished: (run) => {
            finished.push([run.id, run.status])
          },
        },
      ],
    })
    const events = collectEvents(instance)
    instance.register(
      defineWorkflow({
        id: "parent",
        steps: [
          {
            id: "child",
            invoke: async () => waitStep(),
            options: { async: true, nested: true },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )
    const child = instance.register(
      defineWorkflow({
        id: "child",
        steps: [{ id: "a", invoke: async () => "a" }],
        options: { retentionTimeMs: 60_000 },
      })
    )

    const parent = await instance.start({ workflowId: "parent" })
    expect(parent.status).toEqual("waiting")

    await store.createRun(
      {
        id: "child-run",
        workflowId: "child",
        transactionId: "t-child",
        status: "running",
        durability: "summary",
        definitionHash: child.hash,
        input: {},
        context: {},
        metadata: {},
        completesParentStep: true,
        errors: [],
        flags: {},
        parentRunId: parent.runId,
        parentStepId: "child",
        idempotent: false,
        retentionMs: 60_000,
      },
      { unique: true, idempotent: false },
      { owner: "dead", ttlMs: 1 }
    )

    const resumed = await instance.resume("child-run", { force: true })

    expect(resumed.status).toEqual("failed")
    expect(finished).toContainEqual(["child-run", "failed"])
    expect(log.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(RunInterruptedError)
    )
    expect(
      events.some((e) => e.name === "runFinished" && e.runId === "child-run")
    ).toBe(true)

    await until(
      async () => (await store.loadRun(parent.runId))?.status === "compensated"
    )
  })
})

describe("published events", () => {
  it("publishes stepWaiting and runFinished to other instances", async () => {
    const published: NotifierMessage[] = []
    const instance = engine({
      notifier: {
        publish: async (message) => {
          published.push(message)
        },
        subscribe: async () => () => {},
        claimWake: async () => true,
        releaseWake: async () => {},
      },
    })
    instance.register(waitingWorkflow("published"))

    const started = await instance.start({ workflowId: "published" })
    await instance.completeStep(
      { runId: started.runId, stepId: "confirm" },
      { output: "ok" }
    )

    const names = published.flatMap((m) => (m.type === "event" ? [m.name] : []))
    expect(names).toEqual(
      expect.arrayContaining(["stepWaiting", "runFinished"])
    )
    expect(names).toEqual(
      expect.not.arrayContaining([
        "runStarted",
        "runResumed",
        "stepStarted",
        "stepSucceeded",
      ])
    )
  })

  it("publishes a wake when a server hands work to workers", async () => {
    const published: NotifierMessage[] = []
    let subscribeOptions: { wake?: boolean } | undefined
    const instance = engine({
      mode: "server",
      notifier: {
        publish: async (message) => {
          published.push(message)
        },
        subscribe: async (_listener, options) => {
          subscribeOptions = options
          return () => {}
        },
        claimWake: async () => true,
        releaseWake: async () => {},
      },
    })
    instance.register(waitingWorkflow("handed"))

    await instance.start({ workflowId: "handed" })

    expect(subscribeOptions).toEqual({ wake: false })
    expect(published.some((message) => message.type === "wake")).toBe(true)
    expect(published.some((message) => message.type === "event")).toBe(false)
  })
})

describe("RunHandle.wait", () => {
  it("resolves by polling when the run finishes on another instance", async () => {
    const store = new MemoryStore()
    const first = engine({ store, autoBoot: false, pollIntervalMs: 20 })
    const second = engine({ store, autoBoot: false })
    first.register(waitingWorkflow("elsewhere"))
    second.register(waitingWorkflow("elsewhere"))

    const handle = await first.start({ workflowId: "elsewhere" })
    expect(handle.status).toEqual("waiting")
    const waited = handle.wait()

    const done = await second.completeStep(
      { runId: handle.runId, stepId: "confirm" },
      { output: "ok" }
    )
    expect(done.status).toEqual("succeeded")

    expect(await within(waited)).toEqual(
      expect.objectContaining({ status: "succeeded", result: "ok" })
    )
  })

  it("resolves from the notifier when the run finishes on another instance", async () => {
    const store = new MemoryStore()
    const notifier = createMemoryNotifier()
    const first = engine({ store, notifier, pollIntervalMs: 60_000 })
    const second = engine({ store, notifier, autoBoot: false })
    first.register(waitingWorkflow("notified"))
    second.register(waitingWorkflow("notified"))
    await first.boot()

    const handle = await first.start({ workflowId: "notified" })
    const waited = handle.wait()

    await second.completeStep(
      { runId: handle.runId, stepId: "confirm" },
      { output: "ok" }
    )

    expect(await within(waited)).toEqual(
      expect.objectContaining({ status: "succeeded", result: "ok" })
    )
  })
})

describe("locals", () => {
  it("drops the caller's locals once the run parks", async () => {
    const instance = engine({
      extensions: [
        { name: "locals", resolveLocals: () => ({ tag: "resolved" }) },
      ],
    })
    instance.register(
      defineWorkflow({
        id: "parked-locals",
        steps: [
          { id: "confirm", invoke: async () => waitStep() },
          { id: "after", invoke: async (ctx) => ctx.locals.tag },
        ],
        options: { durability: "full", retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("after"),
      })
    )

    const started = await instance.start({
      workflowId: "parked-locals",
      locals: { tag: "start" },
    })
    expect(started.status).toEqual("waiting")

    const done = await instance.completeStep(
      { runId: started.runId, stepId: "confirm" },
      { output: "ok" }
    )
    expect(done.result).toEqual("resolved")
  })

  it("keeps the caller's locals when the run continues after a failed write", async () => {
    const store = new MemoryStore()
    const commit = store.commit.bind(store)
    let failed = false
    jest.spyOn(store, "commit").mockImplementation(async (lease, changes) => {
      const storesFirst = changes.steps?.some(
        (step) => step.stepId === "one" && step.status === "succeeded"
      )
      if (storesFirst && !failed) {
        failed = true
        throw new Error("timeout exceeded when trying to connect")
      }
      return commit(lease, changes)
    })
    const instance = engine({
      store,
      extensions: [
        { name: "locals", resolveLocals: () => ({ tag: "resolved" }) },
      ],
    })
    const seen: unknown[] = []
    instance.register(
      defineWorkflow({
        id: "abandoned-locals",
        steps: [
          {
            id: "one",
            invoke: async (ctx) => seen.push(ctx.locals.tag),
            options: { maxRetries: 1 },
          },
          { id: "two", invoke: async (ctx) => ctx.locals.tag },
        ],
        options: { durability: "full" },
        result: (ctx) => ctx.results.get("two"),
      })
    )

    const handle = await instance.start({
      workflowId: "abandoned-locals",
      locals: { tag: "start" },
    })

    expect(failed).toBe(true)
    expect(handle.result).toEqual("start")
    expect(new Set(seen)).toEqual(new Set(["start"]))
  })

  it("fails a run that is not stored when a step waits", async () => {
    const instance = engine()
    instance.register(
      defineWorkflow({
        id: "unstored-wait",
        steps: [{ id: "confirm", invoke: async () => waitStep() }],
      })
    )

    const handle = await instance.start({ workflowId: "unstored-wait" })

    expect(handle.finished).toBe(true)
    expect(handle.status).toEqual("compensated")
    expect((handle.errors[0].cause as Error).message).toContain(
      "could never resume"
    )
  })
})

describe("dispatch warnings", () => {
  const recovery = {
    heartbeatIntervalMs: 20,
    leaseTtlMs: 100,
    reaperIntervalMs: 20,
  }
  const noDispatcher = (warn: jest.Mock) =>
    warn.mock.calls.filter(([message]) =>
      String(message).includes("No instance dispatches")
    )

  it("warns once when no instance has dispatched for a lease", async () => {
    const store = new MemoryStore()
    const log = logger()
    const server = engine({ store, mode: "server", recovery, logger: log })
    await server.boot()

    await until(() => noDispatcher(log.warn).length > 0)
    await wait(150)
    expect(noDispatcher(log.warn)).toHaveLength(1)
  })

  it("does not warn while a worker dispatches", async () => {
    const store = new MemoryStore()
    const log = logger()
    const worker = engine({ store, recovery })
    await worker.boot()
    const server = engine({ store, mode: "server", recovery, logger: log })
    await server.boot()

    await wait(250)
    expect(noDispatcher(log.warn)).toHaveLength(0)
  })

  it("warns at boot when a server keeps runs in memory", async () => {
    const log = logger()
    const server = engine({ mode: "server", logger: log })
    await server.boot()

    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("memory store")
    )
  })
})

describe("retries that fall due while a run parks", () => {
  it("launches the retried step instead of parking the run", async () => {
    const store = new MemoryStore()
    const workflow = () =>
      defineWorkflow({
        id: "retry-while-parking",
        steps: [
          {
            id: "a",
            invoke: async () => waitStep(),
            options: { async: true, maxRetries: 1 },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    const first = engine({ store, pollIntervalMs: 20 })
    first.register(workflow())
    await first.start({ workflowId: "retry-while-parking", transactionId: "t" })
    await first.shutdown({ graceMs: 0 })

    const second = engine({ store, pollIntervalMs: 20 })
    second.register(workflow())
    await second.boot()
    await second.failStep(
      { workflowId: "retry-while-parking", transactionId: "t", stepId: "a" },
      new Error("again")
    )

    await until(async () => {
      const run = await store.findRun("retry-while-parking", "t", {
        steps: true,
      })
      const step = run?.steps?.[0]
      return step?.status === "waiting" && step.attempt === 2
    })
  })
})

describe("async step handlers", () => {
  it("aborts a running async handler when the run is cancelled", async () => {
    let aborted = false
    const instance = engine()
    instance.register(
      defineWorkflow({
        id: "abort-on-cancel",
        steps: [
          {
            id: "work",
            invoke: async (ctx) => {
              await new Promise<void>((resolve) => {
                if (ctx.signal.aborted) {
                  aborted = true
                  return resolve()
                }
                ctx.signal.addEventListener("abort", () => {
                  aborted = true
                  resolve()
                })
              })
              return waitStep()
            },
            options: { async: true },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )

    const started = await instance.start({ workflowId: "abort-on-cancel" })
    expect(started.status).toEqual("waiting")

    const cancelled = await instance.cancel({ runId: started.runId })

    expect(cancelled.status).toEqual("cancelled")
    expect(aborted).toBe(true)
  })
})

describe("a step that completes another step of its run", () => {
  it("completes it without waiting for its own run", async () => {
    const instance = engine()
    instance.register(
      defineWorkflow({
        id: "completes-sibling",
        steps: [
          {
            id: "confirm",
            invoke: async () => waitStep(),
            options: { async: true },
          },
          {
            id: "confirmer",
            dependsOn: [],
            invoke: async (ctx) => {
              await instance.completeStep(
                { runId: ctx.runId, stepId: "confirm" },
                { output: "confirmed" }
              )
              return "done"
            },
          },
        ],
        options: { retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("confirm"),
      })
    )

    const handle = await within(
      instance.start({ workflowId: "completes-sibling" })
    )

    expect(handle).not.toEqual("timed out")
    expect((handle as RunHandle).status).toEqual("succeeded")
    expect((handle as RunHandle).result).toEqual("confirmed")
  })
})

describe("parent continuation", () => {
  it("continues the parent outside the finishing child's context", async () => {
    const storage = new AsyncLocalStorage<string>()
    const entries: Array<{ workflowId: string; inside?: string }> = []
    const instance = engine({
      extensions: [
        {
          name: "context",
          aroundRun: (invocation, next) => {
            entries.push({
              workflowId: invocation.run.workflowId,
              inside: storage.getStore(),
            })
            return storage.run(invocation.run.workflowId, next)
          },
        },
      ],
    })

    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    instance.register(
      defineWorkflow({
        id: "ctx-child",
        steps: [
          {
            id: "child-step",
            invoke: async () => {
              await gate
              return "from-child"
            },
          },
        ],
        result: (ctx) => ctx.results.get("child-step"),
      })
    )
    instance.register(
      defineWorkflow({
        id: "ctx-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              await instance.start({
                workflowId: "ctx-child",
                parent: {
                  runId: ctx.runId,
                  stepId: ctx.stepId,
                  completeStep: true,
                },
              })
              return waitStep()
            },
            options: { async: true, nested: true },
          },
          { id: "after", invoke: async (ctx) => ctx.results.get("spawn") },
        ],
        result: (ctx) => ctx.results.get("after"),
      })
    )

    const handle = await instance.start({ workflowId: "ctx-parent" })
    expect(handle.status).toEqual("waiting")
    const finished = handle.wait()
    release()

    expect(await within(finished, 3000)).toEqual(
      expect.objectContaining({ status: "succeeded", result: "from-child" })
    )
    const parentSegments = entries.filter((e) => e.workflowId === "ctx-parent")
    expect(parentSegments).toHaveLength(2)
    expect(parentSegments[1].inside).toBeUndefined()
  })
})

describe("timers and parking", () => {
  it("drops a retry timer for a step that already moved on", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({ clock, store, pollIntervalMs: 1000 })
    const compiled = instance.register(
      defineWorkflow({
        id: "stale-retry",
        steps: [
          { id: "a", invoke: async () => "a" },
          {
            id: "confirm",
            invoke: async () => waitStep(),
            options: { async: true },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )
    const created = await store.createRun(
      {
        id: "stale",
        workflowId: "stale-retry",
        transactionId: "t",
        status: "waiting",
        durability: "full",
        definitionHash: compiled.hash,
        input: {},
        context: {},
        metadata: {},
        errors: [],
        flags: {},
        idempotent: false,
        retentionMs: 60_000,
      },
      { unique: true, idempotent: false },
      { owner: "other", ttlMs: 60_000 }
    )
    const lease = (created as { lease: any }).lease
    await store.commit(lease, {
      steps: [
        { stepId: "a", status: "succeeded", attempt: 1 },
        { stepId: "confirm", status: "waiting", attempt: 1 },
      ],
    })
    await store.releaseLease(lease)
    await store.scheduleTimers([
      retryTimer(
        {
          id: "stale",
          workflowId: "stale-retry",
          definitionHash: compiled.hash,
        },
        "a",
        0
      ),
    ])
    const acquire = jest.spyOn(store, "acquireLease")

    await instance.boot()
    await clock.advance(10)
    await flushPromises(50)

    expect(acquire).not.toHaveBeenCalled()
    expect(await store.nextTimerDueAt()).toBeNull()
  })

  it("logs a result that cannot be resolved while the run waits", async () => {
    const log = logger()
    const instance = engine({ logger: log })
    instance.register(
      defineWorkflow({
        id: "park-result",
        steps: [
          {
            id: "confirm",
            invoke: async () => waitStep(),
            options: { async: true },
          },
        ],
        result: () => {
          throw new Error("not yet")
        },
      })
    )

    const handle = await instance.start({ workflowId: "park-result" })

    expect(handle.status).toEqual("waiting")
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("not yet"))
  })
})

async function storedRun(
  store: MemoryStore,
  hash: string,
  workflowId: string,
  steps: Array<{ stepId: string; status: any; attempt: number }>
) {
  const created = await store.createRun(
    {
      id: `run_${workflowId}`,
      workflowId,
      transactionId: "t",
      status: "waiting",
      durability: "full",
      definitionHash: hash,
      input: {},
      context: {},
      metadata: {},
      errors: [],
      flags: {},
      idempotent: false,
      retentionMs: 60_000,
    },
    { unique: true, idempotent: false },
    { owner: "other", ttlMs: 60_000 }
  )
  const lease = (created as { lease: any }).lease
  await store.commit(lease, { steps })
  await store.releaseLease(lease)
  return { id: `run_${workflowId}`, workflowId, definitionHash: hash }
}

describe("stale retry timers", () => {
  it("does not relaunch a step that is waiting on its next attempt", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({ clock, store, pollIntervalMs: 1000 })
    const compiled = instance.register(waitingWorkflow("stale-async-retry"))
    const run = await storedRun(store, compiled.hash, "stale-async-retry", [
      { stepId: "confirm", status: "waiting", attempt: 2 },
    ])
    await store.scheduleTimers([retryTimer(run, "confirm", 0)])
    const acquire = jest.spyOn(store, "acquireLease")

    await instance.boot()
    await clock.advance(10)
    await flushPromises(50)

    expect(acquire).not.toHaveBeenCalled()
    const step = (await store.loadRun(run.id, { steps: true }))!.steps![0]
    expect(step).toEqual(
      expect.objectContaining({ status: "waiting", attempt: 2 })
    )
  })

  it("deletes the step's retry timer when the step is retried by hand", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({ clock, store, autoBoot: false })
    const compiled = instance.register(waitingWorkflow("manual-retry"))
    const run = await storedRun(store, compiled.hash, "manual-retry", [
      { stepId: "confirm", status: "retry_scheduled", attempt: 1 },
    ])
    await store.scheduleTimers([retryTimer(run, "confirm", 60_000)])

    const handle = await instance.retryStep({
      runId: run.id,
      stepId: "confirm",
    })

    expect(handle.status).toEqual("waiting")
    expect(await store.nextTimerDueAt()).toBeNull()
    expect(
      (await store.loadRun(run.id, { steps: true }))!.steps![0].status
    ).toEqual("waiting")
  })
})

describe("unexpected executor failures", () => {
  it("releases the lease and schedules a resume", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({
      clock,
      store,
      autoBoot: false,
      extensions: [
        {
          name: "boom",
          aroundRun: async () => {
            throw new Error("boom")
          },
        },
      ],
    })
    instance.register(waitingWorkflow("fails-unexpectedly"))

    await expect(
      instance.start({ workflowId: "fails-unexpectedly", transactionId: "t" })
    ).rejects.toThrow("boom")

    const run = (await store.findRun("fails-unexpectedly", "t"))!
    expect((await store.acquireLease(run.id, "other", 1000)).ok).toBe(true)
    expect(await store.nextTimerDueAt()).toEqual(new Date(clock.now() + 5000))
  })
})

describe("shutdown", () => {
  it("settles pending waits and refuses new runs", async () => {
    const instance = engine()
    instance.register(waitingWorkflow("stopped-wait"))
    const handle = await instance.start({ workflowId: "stopped-wait" })
    const waiting = handle.wait()

    await instance.shutdown({ graceMs: 0 })

    await expect(waiting).rejects.toBeInstanceOf(EngineStoppedError)
    await expect(handle.wait()).rejects.toBeInstanceOf(EngineStoppedError)
    await expect(
      instance.start({ workflowId: "stopped-wait" })
    ).rejects.toBeInstanceOf(EngineStoppedError)
  })

  it("stops retrying a step once shutdown aborts it", async () => {
    const instance = engine()
    let calls = 0
    let started!: () => void
    const firstCall = new Promise<void>((resolve) => (started = resolve))
    instance.register(
      defineWorkflow({
        id: "retry-shutdown",
        steps: [
          {
            id: "a",
            invoke: (ctx) =>
              new Promise((_, reject) => {
                calls++
                started()
                if (ctx.signal.aborted) {
                  reject(new Error("aborted"))
                }
                ctx.signal.addEventListener("abort", () =>
                  reject(new Error("aborted"))
                )
              }),
            options: { maxRetries: 3 },
          },
        ],
      })
    )

    const run = instance.start({ workflowId: "retry-shutdown" })
    await firstCall
    await instance.shutdown({ graceMs: 0 })
    await run.catch(() => undefined)
    await wait(20)

    expect(calls).toEqual(1)
  })

  it("aborts in-flight compensation handlers once shutdown grace expires", async () => {
    const instance = engine()
    let compStarted!: () => void
    const started = new Promise<void>((r) => (compStarted = r))
    let aborted = false
    instance.register(
      defineWorkflow({
        id: "comp-shutdown",
        steps: [
          {
            id: "a",
            invoke: async () => "a",
            compensate: (_input, ctx) =>
              new Promise<void>((resolve) => {
                compStarted()
                ctx.signal.addEventListener("abort", () => {
                  aborted = true
                  resolve()
                })
              }),
          },
          {
            id: "b",
            dependsOn: ["a"],
            invoke: async () => {
              throw new Error("trigger-comp")
            },
          },
        ],
      })
    )

    const running = instance.start({ workflowId: "comp-shutdown" })
    await started
    await instance.shutdown({ graceMs: 10 })
    await running

    expect(aborted).toBe(true)
  })

  it("leaves a run completed on a stopped instance to another one", async () => {
    const store = new MemoryStore()
    const first = engine({ store })
    first.register(waitingWorkflow("handed-over"))
    const started = await first.start({ workflowId: "handed-over" })
    await first.shutdown({ graceMs: 0 })
    const acquire = jest.spyOn(store, "acquireLease")

    const completed = await first.completeStep(
      { runId: started.runId, stepId: "confirm" },
      { output: "ok" }
    )
    expect(completed.status).toEqual("waiting")
    expect(acquire).not.toHaveBeenCalled()
    acquire.mockRestore()

    const second = engine({ store, pollIntervalMs: 20 })
    second.register(waitingWorkflow("handed-over"))
    await second.boot()
    await until(
      async () => (await store.loadRun(started.runId))!.status === "succeeded"
    )
  })
})

describe("children finishing before their parent waits", () => {
  it("completes the parent's step before it parks", async () => {
    const log = logger()
    const instance = engine({ logger: log })
    instance.register(
      defineWorkflow({
        id: "quick-child",
        steps: [{ id: "only", invoke: async () => "from-child" }],
        result: (ctx) => ctx.results.get("only"),
      })
    )
    instance.register(
      defineWorkflow({
        id: "slow-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              await instance.start({
                workflowId: "quick-child",
                parent: {
                  runId: ctx.runId,
                  stepId: ctx.stepId,
                  completeStep: true,
                },
              })
              return waitStep()
            },
            options: { nested: true },
          },
          { id: "after", invoke: async (ctx) => ctx.results.get("spawn") },
        ],
        options: { retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("after"),
      })
    )

    const handle = await instance.start({ workflowId: "slow-parent" })

    expect(handle).toEqual(
      expect.objectContaining({ status: "succeeded", result: "from-child" })
    )
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('could not complete step "spawn"')
    )
  })
})

describe("a nested step run again while its child still runs", () => {
  it("lets the child it waits on complete the later attempt", async () => {
    const store = new MemoryStore()
    const instance = engine({ store, pollIntervalMs: 20 })
    let releaseChild!: () => void
    const childHeld = new Promise<void>((resolve) => (releaseChild = resolve))
    const spawned: number[] = []

    instance.register(
      defineWorkflow({
        id: "held-child",
        steps: [
          {
            id: "hold",
            invoke: async () => {
              await childHeld
              return "from-child"
            },
          },
        ],
        result: (ctx) => ctx.results.get("hold"),
      })
    )
    instance.register(
      defineWorkflow({
        id: "adopting-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              spawned.push(ctx.attempt)
              try {
                await instance.start({
                  workflowId: "held-child",
                  transactionId: "held-child-tx",
                  parent: {
                    runId: ctx.runId,
                    stepId: ctx.stepId,
                    completeStep: true,
                  },
                })
              } catch (error) {
                if (!(error instanceof TransactionAlreadyStartedError)) {
                  throw error
                }
              }
              return waitStep()
            },
            options: { async: true, nested: true },
          },
          { id: "after", invoke: async (ctx) => ctx.results.get("spawn") },
        ],
        options: { retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("after"),
      })
    )
    await instance.boot()

    const parent = await instance.start({ workflowId: "adopting-parent" })
    await until(() => spawned.length === 1)

    // Recovery takes the step's owner for dead and runs the step again.
    await store.recoverOrphanedSteps(new Date(Date.now() + 60_000))
    await until(() => spawned.length === 2)
    await until(
      async () => (await store.loadRun(parent.runId))!.status === "waiting"
    )

    releaseChild()
    await until(
      async () => (await store.loadRun(parent.runId))!.status === "succeeded"
    )
    expect((await store.loadRun(parent.runId))!.result).toEqual("from-child")
  })
})

describe("a step that starts a child, run again after its instance stopped", () => {
  it("waits on the child the interrupted attempt started instead of starting another", async () => {
    const store = new MemoryStore()
    const first = engine({ store, pollIntervalMs: 20, instanceId: "first" })
    const second = engine({ store, pollIntervalMs: 20, instanceId: "second" })
    let releaseChild!: () => void
    const childHeld = new Promise<void>((resolve) => (releaseChild = resolve))
    const attempts: number[] = []

    for (const instance of [first, second]) {
      instance.register(
        defineWorkflow({
          id: "held-sync-child",
          steps: [
            {
              id: "hold",
              invoke: async () => {
                await childHeld
                return "from-child"
              },
              options: { maxRetries: 1 },
            },
          ],
          options: { durability: "full", retentionTimeMs: 60_000 },
          result: (ctx) => ctx.results.get("hold"),
        })
      )
      instance.register(
        defineWorkflow({
          id: "sync-parent",
          steps: [
            {
              id: "spawn",
              invoke: async (ctx) => {
                attempts.push(ctx.attempt)
                const child = await instance.start({
                  workflowId: "held-sync-child",
                  transactionId:
                    ctx.attempt > 1
                      ? `sync-child-tx-attempt-${ctx.attempt}`
                      : "sync-child-tx",
                  parent: { runId: ctx.runId, stepId: ctx.stepId },
                })
                return child.result
              },
            },
          ],
          options: { durability: "full", retentionTimeMs: 60_000 },
          result: (ctx) => ctx.results.get("spawn"),
        })
      )
    }
    await first.boot()
    await second.boot()

    const parent = first.start({ workflowId: "sync-parent" }).catch(() => null)
    await until(() => attempts.length === 1)
    const [[parentRun]] = await store.queryRuns({ workflowId: "sync-parent" })

    await first.shutdown({ graceMs: 0 })
    await until(() => attempts.length === 2)
    releaseChild()
    await parent

    await until(
      async () => (await store.loadRun(parentRun.id))!.status === "succeeded"
    )
    expect((await store.loadRun(parentRun.id))!.result).toEqual("from-child")
    const [children] = await store.queryRuns({ parentRunId: parentRun.id })
    expect(children.map((child) => child.transactionId)).toEqual([
      "sync-child-tx",
    ])
  })

  it("keeps waiting on the child when the step is interrupted again after it took the child over", async () => {
    const store = new MemoryStore()
    const instances = ["first", "second", "third"].map((instanceId) =>
      engine({ store, pollIntervalMs: 20, instanceId })
    )
    let releaseChild!: () => void
    const childHeld = new Promise<void>((resolve) => (releaseChild = resolve))
    const attempts: number[] = []

    for (const instance of instances) {
      instance.register(
        defineWorkflow({
          id: "twice-held-child",
          steps: [
            {
              id: "hold",
              invoke: async () => {
                await childHeld
                return "from-child"
              },
              options: { maxRetries: 2 },
            },
          ],
          options: { durability: "full", retentionTimeMs: 60_000 },
          result: (ctx) => ctx.results.get("hold"),
        })
      )
      instance.register(
        defineWorkflow({
          id: "twice-interrupted-parent",
          steps: [
            {
              id: "spawn",
              invoke: async (ctx) => {
                attempts.push(ctx.attempt)
                const child = await instance.start({
                  workflowId: "twice-held-child",
                  transactionId: `twice-child-tx-attempt-${ctx.attempt}`,
                  parent: { runId: ctx.runId, stepId: ctx.stepId },
                })
                return child.result
              },
            },
          ],
          options: { durability: "full", retentionTimeMs: 60_000 },
          result: (ctx) => ctx.results.get("spawn"),
        })
      )
    }
    const [first, second, third] = instances
    await first.boot()
    await second.boot()

    void first
      .start({ workflowId: "twice-interrupted-parent" })
      .catch(() => null)
    await until(() => attempts.length === 1)
    const [[parentRun]] = await store.queryRuns({
      workflowId: "twice-interrupted-parent",
    })

    await first.shutdown({ graceMs: 0 })
    await until(() => attempts.length === 2)
    await third.boot()
    await second.shutdown({ graceMs: 0 })
    await until(() => attempts.length === 3)
    releaseChild()

    await until(
      async () => (await store.loadRun(parentRun.id))!.status === "succeeded"
    )
    expect((await store.loadRun(parentRun.id))!.result).toEqual("from-child")
    const [children] = await store.queryRuns({ parentRunId: parentRun.id })
    expect(children.map((child) => child.transactionId)).toEqual([
      "twice-child-tx-attempt-1",
    ])
  })

  it.each([
    ["different inputs", ["a", "b", "c"]],
    ["the same input", ["same", "same"]],
  ])(
    "gives each call of a step that starts several children its own child, with %s",
    async (_name, items) => {
      const store = new MemoryStore()
      const first = engine({ store, pollIntervalMs: 20, instanceId: "first" })
      const second = engine({ store, pollIntervalMs: 20, instanceId: "second" })
      let releaseChildren!: () => void
      const childrenHeld = new Promise<void>(
        (resolve) => (releaseChildren = resolve)
      )
      const attempts: number[] = []
      let started = 0

      for (const instance of [first, second]) {
        instance.register(
          defineWorkflow({
            id: "item-child",
            steps: [
              {
                id: "hold",
                invoke: async (ctx) => {
                  started++
                  await childrenHeld
                  return `${(ctx.input as { item: string }).item}:${ctx.transactionId}`
                },
                options: { maxRetries: 1 },
              },
            ],
            options: { durability: "full", retentionTimeMs: 60_000 },
            result: (ctx) => ctx.results.get("hold"),
          })
        )
        instance.register(
          defineWorkflow({
            id: "fan-out-parent",
            steps: [
              {
                id: "spawn",
                invoke: async (ctx) => {
                  attempts.push(ctx.attempt)
                  return Promise.all(
                    items.map(async (item, index) => {
                      const child = await instance.start({
                        workflowId: "item-child",
                        transactionId: `item-${index}-attempt-${ctx.attempt}`,
                        input: { item },
                        parent: { runId: ctx.runId, stepId: ctx.stepId },
                      })
                      return child.result
                    })
                  )
                },
              },
            ],
            options: { durability: "full", retentionTimeMs: 60_000 },
            result: (ctx) => ctx.results.get("spawn"),
          })
        )
      }
      await first.boot()
      await second.boot()

      void first.start({ workflowId: "fan-out-parent" }).catch(() => null)
      await until(() => started === items.length)
      const [[parentRun]] = await store.queryRuns({
        workflowId: "fan-out-parent",
      })

      await first.shutdown({ graceMs: 0 })
      await until(() => attempts.length === 2)
      releaseChildren()

      await until(
        async () => (await store.loadRun(parentRun.id))!.status === "succeeded"
      )
      // Calls with the same input may take each other's child, but each
      // takes one of the interrupted attempt's children.
      expect(
        [...((await store.loadRun(parentRun.id))!.result as string[])].sort()
      ).toEqual(items.map((item, index) => `${item}:item-${index}-attempt-1`))
      const [children] = await store.queryRuns({ parentRunId: parentRun.id })
      expect(children.map((child) => child.transactionId).sort()).toEqual(
        items.map((_item, index) => `item-${index}-attempt-1`)
      )
    }
  )

  it("takes the result of the child the interrupted attempt started when it already finished", async () => {
    const store = new MemoryStore()
    const childWorkflow = defineWorkflow({
      id: "finished-sync-child",
      steps: [
        {
          id: "hold",
          invoke: async () => {
            await childHeld
            return "from-child"
          },
          options: { maxRetries: 1 },
        },
      ],
      options: { durability: "full", retentionTimeMs: 60_000 },
      result: (ctx) => ctx.results.get("hold"),
    })
    let releaseChild!: () => void
    const childHeld = new Promise<void>((resolve) => (releaseChild = resolve))
    const attempts: number[] = []
    const parentWorkflow = (instance: Engine) =>
      defineWorkflow({
        id: "finished-sync-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              attempts.push(ctx.attempt)
              const child = await instance.start({
                workflowId: "finished-sync-child",
                transactionId:
                  ctx.attempt > 1
                    ? `finished-child-tx-attempt-${ctx.attempt}`
                    : "finished-child-tx",
                parent: { runId: ctx.runId, stepId: ctx.stepId },
              })
              return child.result
            },
          },
        ],
        options: { durability: "full", retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("spawn"),
      })

    const first = engine({ store, pollIntervalMs: 20, instanceId: "first" })
    first.register(childWorkflow)
    first.register(parentWorkflow(first))
    await first.boot()
    void first.start({ workflowId: "finished-sync-parent" }).catch(() => null)
    await until(() => attempts.length === 1)
    const [[parentRun]] = await store.queryRuns({
      workflowId: "finished-sync-parent",
    })
    await first.shutdown({ graceMs: 0 })

    // Only the child is continued until it finished.
    const childOnly = engine({ store, pollIntervalMs: 20, instanceId: "child" })
    childOnly.register(childWorkflow)
    await childOnly.boot()
    releaseChild()
    await until(async () => {
      const [[child]] = await store.queryRuns({
        workflowId: "finished-sync-child",
      })
      return child?.status === "succeeded"
    })

    const second = engine({ store, pollIntervalMs: 20, instanceId: "second" })
    second.register(childWorkflow)
    second.register(parentWorkflow(second))
    await second.boot()
    await until(
      async () => (await store.loadRun(parentRun.id))!.status === "succeeded"
    )
    expect(attempts).toEqual([1, 2])
    expect((await store.loadRun(parentRun.id))!.result).toEqual("from-child")
    const [children] = await store.queryRuns({ parentRunId: parentRun.id })
    expect(children.map((child) => child.transactionId)).toEqual([
      "finished-child-tx",
    ])
  })
})

describe("cancelling a run while an async step's handler still runs on another instance", () => {
  it("compensates the step only after its handler returned", async () => {
    const store = new MemoryStore()
    const first = engine({ store, pollIntervalMs: 20, instanceId: "first" })
    const second = engine({ store, pollIntervalMs: 20, instanceId: "second" })
    let releaseHandler!: () => void
    const handlerHeld = new Promise<void>((r) => (releaseHandler = r))
    let handlerStarted = false
    const log: string[] = []

    for (const instance of [first, second]) {
      instance.register(
        defineWorkflow({
          id: "held-async",
          steps: [
            {
              id: "before",
              invoke: async () => "before",
              compensate: async () => void log.push("compensate before"),
            },
            {
              id: "confirm",
              invoke: async () => {
                handlerStarted = true
                await handlerHeld
                log.push("confirm effect")
                return waitStep()
              },
              compensate: async () => void log.push("compensate confirm"),
              options: { async: true },
            },
          ],
          options: { durability: "full", retentionTimeMs: 60_000 },
        })
      )
    }
    await first.boot()
    await second.boot()

    const started = await first.start({ workflowId: "held-async" })
    await until(() => handlerStarted)

    await second.cancel({ runId: started.runId })
    await wait(100)
    expect(log).toEqual([])

    releaseHandler()
    await until(
      async () => (await store.loadRun(started.runId))!.status === "cancelled"
    )
    expect(log).toEqual([
      "confirm effect",
      "compensate confirm",
      "compensate before",
    ])
  })
})

describe("a nested step retried after its child failed", () => {
  it("runs a new child for every attempt", async () => {
    const store = new MemoryStore()
    const instance = engine({ store, pollIntervalMs: 20 })
    const childRuns: number[] = []

    instance.register(
      defineWorkflow({
        id: "failing-child",
        steps: [
          {
            id: "fail",
            invoke: async () => {
              childRuns.push(childRuns.length + 1)
              throw new Error("child failed")
            },
          },
        ],
      })
    )
    instance.register(
      defineWorkflow({
        id: "retrying-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              await instance.start({
                workflowId: "failing-child",
                transactionId: "failing-child-tx",
                parent: {
                  runId: ctx.runId,
                  stepId: ctx.stepId,
                  completeStep: true,
                },
              })
              return waitStep()
            },
            options: { async: true, nested: true, maxRetries: 2 },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )
    await instance.boot()

    const parent = await instance.start({ workflowId: "retrying-parent" })
    await until(
      async () => (await store.loadRun(parent.runId))!.status === "compensated"
    )
    const [children] = await store.queryRuns({ parentRunId: parent.runId })
    expect(childRuns).toEqual([1, 2, 3])
    // Each attempt fails with its own child, none with an earlier one's.
    expect(children.map((child) => child.status)).not.toContain("cancelled")
  })
})

describe("run timeouts with steps still running", () => {
  it("waits for a running step instead of spinning", async () => {
    const instance = engine({ pollIntervalMs: 5 })
    instance.register(
      defineWorkflow({
        id: "slow-step-timeout",
        steps: [
          {
            id: "slow",
            // Ignores the abort signal, so it is still running at the timeout.
            invoke: async () => {
              await wait(200)
              return stepOutput("late")
            },
          },
        ],
        options: { timeoutMs: 20 },
      })
    )

    const handle = await within(
      instance.start({ workflowId: "slow-step-timeout" }),
      3000
    )

    expect(handle).not.toEqual("timed out")
    expect((handle as RunHandle).status).toEqual("compensated")
  })

  it("preempts a never-resolving step on run timeoutMs", async () => {
    const instance = engine({ pollIntervalMs: 5 })
    instance.register(
      defineWorkflow({
        id: "hung-run-timeout",
        steps: [
          {
            id: "hung",
            invoke: () => new Promise(() => {}),
          },
        ],
        options: { timeoutMs: 20 },
      })
    )

    const handle = await within(
      instance.start({ workflowId: "hung-run-timeout" }),
      500
    )

    expect(handle).not.toEqual("timed out")
    expect((handle as RunHandle).status).toEqual("compensated")
  })

  it.each(["shared", "server"] as const)(
    "times out a stored run during a slow step in %s mode, without waiting for the step",
    async (mode) => {
      const instance = engine({
        store: new MemoryStore(),
        mode,
        pollIntervalMs: 5,
      })
      instance.register(
        defineWorkflow({
          id: "slow-stored-run",
          steps: [{ id: "slow", invoke: () => wait(1_500) }],
          options: { timeoutMs: 100, retentionTimeMs: 60_000 },
        })
      )

      const handle = await within(
        instance.start({ workflowId: "slow-stored-run" }),
        700
      )

      expect(handle).not.toEqual("timed out")
      expect((handle as RunHandle).status).toEqual("compensated")
    }
  )
})

describe("ephemeral retention for resumed unretained runs", () => {
  it("lets server handle.wait() read the result of an unretained run finished on a worker, then expires it", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const server = engine({
      store,
      clock,
      mode: "server",
      pollIntervalMs: 50,
      ephemeralRetentionMs: 5_000,
    })
    const worker = engine({
      store,
      clock,
      mode: "worker",
      pollIntervalMs: 50,
      ephemeralRetentionMs: 5_000,
    })

    const workflow = defineWorkflow({
      id: "unretained-split",
      steps: [
        {
          id: "confirm",
          invoke: async () => waitStep(),
          options: { async: true },
        },
        {
          id: "finish",
          dependsOn: ["confirm"],
          invoke: async (ctx) => `done:${ctx.results.get("confirm")}`,
        },
      ],
      result: (ctx) => ctx.results.get("finish"),
    })
    server.register(workflow)
    worker.register(workflow)
    await worker.boot()

    const started = await server.start({ workflowId: "unretained-split" })
    const waited = started.wait()

    await clock.advance(60)
    await worker.completeStep(
      { runId: started.runId, stepId: "confirm" },
      { output: "yes" }
    )
    await clock.advance(60)

    const done = await waited
    expect(done.status).toEqual("succeeded")
    expect(done.result).toEqual("done:yes")

    // Once ephemeral retention passes, cleanup removes the run.
    await clock.advance(6_000)
    await store.deleteExpired()
    expect(await store.loadRun(started.runId)).toBeNull()
  })
})

describe("summary durability", () => {
  it.each([
    ["the definition", { store: true }, {}],
    ["the definition", { retentionTimeMs: 60_000 }, {}],
    ["the definition", { idempotent: true }, {}],
    ["the call", {}, { retentionTimeMs: 60_000 }],
    ["the call", {}, { idempotent: true }],
  ])(
    "is never chosen for a run with compensations when %s only asks to store it",
    async (_, definitionOptions, callOptions) => {
      const clock = new FakeClock()
      const store = new MemoryStore({ clock })
      const instance = engine({ store, clock, autoBoot: false })
      instance.register(
        defineWorkflow({
          id: "undo",
          steps: [
            { id: "a", invoke: async () => "ok", compensate: async () => {} },
          ],
          options: definitionOptions,
        })
      )
      const handle = await instance.start({
        workflowId: "undo",
        options: callOptions,
      })
      expect(handle.run.durability).toEqual("full")
    }
  )

  it("is kept when asked for explicitly", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({ store, clock, autoBoot: false })
    instance.register(
      defineWorkflow({
        id: "undo-summary",
        steps: [
          { id: "a", invoke: async () => "ok", compensate: async () => {} },
        ],
        options: { retentionTimeMs: 60_000, durability: "summary" },
      })
    )
    const handle = await instance.start({ workflowId: "undo-summary" })
    expect(handle.run.durability).toEqual("summary")
  })
})

describe("none durability", () => {
  it.each([
    ["the definition", { retentionTimeMs: 60_000 }, {}],
    ["the call", {}, { retentionTimeMs: 60_000 }],
  ])(
    "never writes the run when %s sets a retention time",
    async (_, definitionOptions, callOptions) => {
      const store = new MemoryStore()
      const createRun = jest.spyOn(store, "createRun")
      const instance = engine({ store })
      instance.register(
        defineWorkflow({
          id: "secret",
          steps: [
            {
              id: "a",
              invoke: async () => "token",
              compensate: async () => {},
            },
          ],
          options: { durability: "none", ...definitionOptions },
        })
      )

      const handle = await instance.start({
        workflowId: "secret",
        options: callOptions,
      })

      expect(handle.status).toEqual("succeeded")
      expect(createRun).not.toHaveBeenCalled()
      expect(await store.queryRuns({})).toEqual([[], 0])
    }
  )
})

describe("interrupted summary runs", () => {
  it("does not poison idempotent starts after a summary run crashes mid-flight", async () => {
    const clock = new FakeClock()
    const store = new MemoryStore({ clock })
    const instance = engine({ store, clock, autoBoot: false })
    const compiled = instance.register(
      defineWorkflow({
        id: "summary-idem",
        steps: [{ id: "a", invoke: async () => "ok" }],
        options: { idempotent: true, durability: "summary" },
        result: (ctx) => ctx.results.get("a"),
      })
    )

    // Simulate a crashed summary run left in `running`.
    await store.createRun(
      {
        id: "crashed-summary",
        workflowId: "summary-idem",
        transactionId: "tx-idem",
        status: "running",
        durability: "summary",
        definitionHash: compiled.hash,
        input: undefined,
        context: {},
        metadata: {},
        errors: [],
        flags: {},
        parentRunId: null,
        parentStepId: null,
        idempotent: true,
        retentionMs: null,
        cancelRequestedAt: null,
      },
      { unique: true, idempotent: true }
    )

    const recovered = await instance.resume("crashed-summary")
    expect(recovered.status).toEqual("failed")
    expect(recovered.run.flags.interrupted).toBe(true)

    // Starting again with the same transactionId runs fresh instead of
    // replaying the interrupted failure.
    const retried = await instance.start({
      workflowId: "summary-idem",
      transactionId: "tx-idem",
    })
    expect(retried.existing).toBeFalsy()
    expect(retried.status).toEqual("succeeded")
    expect(retried.result).toEqual("ok")
  })

  it("keeps an interrupted summary run without retention only for the ephemeral retention", async () => {
    const store = new MemoryStore()
    const instance = engine({ store, ephemeralRetentionMs: 60_000 })
    const compiled = instance.register(
      defineWorkflow({
        id: "summary-unretained",
        steps: [{ id: "a", invoke: async () => "ok" }],
        options: { idempotent: true, durability: "summary" },
      })
    )
    await store.createRun(
      {
        id: "crashed-unretained",
        workflowId: "summary-unretained",
        transactionId: "tx-unretained",
        status: "running",
        durability: "summary",
        definitionHash: compiled.hash,
        input: undefined,
        context: {},
        metadata: {},
        errors: [],
        flags: {},
        idempotent: true,
        retentionMs: null,
      },
      { unique: true, idempotent: true },
      { owner: "dead", ttlMs: 1 }
    )

    const recovered = await instance.resume("crashed-unretained", {
      force: true,
    })

    expect(recovered.status).toEqual("failed")
    const stored = await store.loadRun("crashed-unretained")
    expect(stored?.retainUntil).toBeInstanceOf(Date)
  })
})

describe("child run bookkeeping", () => {
  it("keeps the metadata a child was started with as the caller passed it", async () => {
    const store = new MemoryStore()
    const instance = engine({ store })
    let childRunId: string | undefined
    instance.register(
      defineWorkflow({
        id: "meta-child",
        steps: [{ id: "a", invoke: async () => "a" }],
        options: { retentionTimeMs: 60_000 },
      })
    )
    instance.register(
      defineWorkflow({
        id: "meta-parent",
        steps: [
          {
            id: "spawn",
            invoke: async (ctx) => {
              const child = await instance.start({
                workflowId: "meta-child",
                metadata: { source: "test" },
                parent: { runId: ctx.runId, stepId: ctx.stepId },
              })
              childRunId = child.runId
              return child.result
            },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )

    const parent = await instance.start({ workflowId: "meta-parent" })
    const child = await store.loadRun(childRunId!)

    expect(child?.metadata).toEqual({ source: "test" })
    expect(child).toEqual(
      expect.objectContaining({
        rootRunId: parent.runId,
        parentStepAttempt: 1,
        completesParentStep: false,
      })
    )
  })
})

describe("skipped nested steps", () => {
  it("continues past a step that skips before starting its child", async () => {
    const instance = engine({ store: new MemoryStore() })
    instance.register(
      defineWorkflow({
        id: "skip-parent",
        steps: [
          {
            id: "spawn",
            invoke: async () => skipStep(),
            options: { async: true, nested: true },
          },
          { id: "after", invoke: async () => "after" },
        ],
        result: (ctx) => ctx.results.get("after"),
        options: { retentionTimeMs: 60_000 },
      })
    )

    const handle = await instance.start({ workflowId: "skip-parent" })

    expect(await within(handle.wait(), 3000)).toEqual(
      expect.objectContaining({ status: "succeeded", result: "after" })
    )
  })
})

describe("store writes of a stored run", () => {
  it("writes only the steps between the run's own changes", async () => {
    const store = new MemoryStore()
    const commits: RunChanges[] = []
    const commit = store.commit.bind(store)
    store.commit = (lease, changes) => {
      commits.push(changes)
      return commit(lease, changes)
    }
    const instance = engine({ store })
    const undo = async () => {}
    instance.register(
      defineWorkflow({
        id: "stored-steps",
        steps: [
          { id: "a", invoke: async () => "a", compensate: undo },
          { id: "b", invoke: async () => "b", compensate: undo },
          { id: "c", invoke: async () => "c", compensate: undo },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )

    const handle = await instance.start({ workflowId: "stored-steps" })

    expect(handle.run.durability).toEqual("full")
    expect(handle.status).toEqual("succeeded")
    expect(commits.length).toBeGreaterThan(1)
    expect(commits.slice(0, -1).map(changesRun)).toEqual(
      commits.slice(0, -1).map(() => false)
    )
    expect(changesRun(commits[commits.length - 1])).toBe(true)
  })

  it("deletes the resume timer of an outside completion with the run's commit", async () => {
    const store = new MemoryStore()
    const commits: RunChanges[] = []
    const commit = store.commit.bind(store)
    store.commit = (lease, changes) => {
      commits.push(changes)
      return commit(lease, changes)
    }
    const completeTimer = jest.spyOn(store, "completeTimer")
    const loadRun = jest.spyOn(store, "loadRun")
    const acquireLease = jest.spyOn(store, "acquireLease")
    const instance = engine({ store })
    instance.register(waitingWorkflow("resume-timer"))

    const started = await instance.start({ workflowId: "resume-timer" })
    commits.length = 0
    loadRun.mockClear()
    const done = await instance.completeStep(
      { runId: started.runId, stepId: "confirm" },
      { output: "ok" }
    )

    expect(done.status).toEqual("succeeded")
    expect(commits.map((c) => c.completeTimer)).toContainEqual({
      id: `resume:${started.runId}`,
      generation: expect.any(Number),
    })
    expect(completeTimer).not.toHaveBeenCalled()
    expect(acquireLease).toHaveBeenLastCalledWith(
      started.runId,
      expect.any(String),
      expect.any(Number),
      expect.objectContaining({ load: true })
    )
    // Only to find the run the completion is for.
    expect(loadRun).toHaveBeenCalledTimes(1)
  })
})

function quietNotifier(overrides: Partial<Notifier> = {}): Notifier {
  return {
    publish: async () => {},
    subscribe: async () => async () => {},
    claimWake: async () => true,
    releaseWake: async () => {},
    ...overrides,
  }
}

const flakyFirstAttempt = (id: string) =>
  defineWorkflow({
    id,
    steps: [
      {
        id: "flaky",
        invoke: async (ctx) => {
          if (ctx.attempt === 1) {
            throw new Error("flaky")
          }
          return "ok"
        },
        options: { maxRetries: 2, retryIntervalMs: 20 },
      },
      { id: "after", invoke: async () => "after" },
    ],
    options: { retentionTimeMs: 60_000 },
  })

describe("workflow loader", () => {
  it("runs before a registered workflow is continued, so it can load its hooks", async () => {
    const instance = engine({ pollIntervalMs: 20 })
    const loaded: string[] = []
    instance.setWorkflowLoader({
      ids: () => ["loaded-hooks"],
      load: (workflowId) => {
        loaded.push(workflowId)
      },
    })
    instance.register(
      defineWorkflow({
        id: "loaded-hooks",
        steps: [
          {
            id: "flaky",
            invoke: async (ctx) => {
              if (ctx.attempt === 1) {
                throw new Error("flaky")
              }
              return "ok"
            },
            options: { maxRetries: 1, retryIntervalMs: 20 },
          },
          { id: "hook", invoke: async () => loaded.length },
        ],
        options: { retentionTimeMs: 60_000 },
        result: (ctx) => ctx.results.get("hook"),
      })
    )

    const handle = await instance.start({ workflowId: "loaded-hooks" })

    expect(handle.status).toEqual("succeeded")
    expect(handle.result).toBeGreaterThan(0)
  })
})

describe("a retry whose commit fails", () => {
  it("continues the run instead of parking it with nothing to resume it", async () => {
    const store = new MemoryStore()
    const commit = store.commit.bind(store)
    let failed = false
    jest.spyOn(store, "commit").mockImplementation(async (lease, changes) => {
      const storesRetry = changes.steps?.some(
        (step) =>
          step.stepId === "charge" &&
          step.attempt === 2 &&
          step.status === "running"
      )
      if (storesRetry && !failed) {
        failed = true
        // Slow enough for the sibling to settle while it is in flight.
        await wait(60)
        throw new Error("timeout exceeded when trying to connect")
      }
      return commit(lease, changes)
    })
    const instance = engine({ store, pollIntervalMs: 50 })
    let calls = 0
    instance.register(
      defineWorkflow({
        id: "retry-commit-fails",
        steps: [
          {
            id: "charge",
            dependsOn: [],
            invoke: async () => {
              calls++
              if (calls === 1) {
                await wait(10)
                throw new Error("flaky upstream")
              }
              return "charged"
            },
            options: { maxRetries: 3 },
          },
          {
            id: "sibling",
            dependsOn: [],
            invoke: async () => {
              await wait(30)
              return "ok"
            },
          },
        ],
        options: { durability: "full", retentionTimeMs: 60_000 },
      })
    )

    const handle = await instance.start({ workflowId: "retry-commit-fails" })

    expect(failed).toBe(true)
    expect(handle.status).toEqual("succeeded")
  })

  it("keeps the caller of an auto-retried run waiting until the run continues", async () => {
    const store = new MemoryStore()
    const commit = store.commit.bind(store)
    let failed = false
    jest.spyOn(store, "commit").mockImplementation(async (lease, changes) => {
      const storesRetried = changes.steps?.some(
        (step) =>
          step.stepId === "flaky" &&
          step.attempt === 2 &&
          step.status === "succeeded"
      )
      if (storesRetried && !failed) {
        failed = true
        throw new Error("timeout exceeded when trying to connect")
      }
      return commit(lease, changes)
    })
    const instance = engine({ store, pollIntervalMs: 20 })
    instance.register(flakyFirstAttempt("auto-retry-commit-fails"))

    const starting = instance.start({ workflowId: "auto-retry-commit-fails" })
    starting.catch(() => undefined)

    expect(await within(starting, 500)).toEqual("timed out")
    expect(failed).toBe(true)
  })
})

describe("boot retried while a failed boot cleans up", () => {
  it("keeps the handles of the boot that succeeded", async () => {
    const store = new MemoryStore()
    const release = store.releaseLeasesOf.bind(store)
    let fail = true
    jest
      .spyOn(store, "releaseLeasesOf")
      .mockImplementation(async (owner: string) => {
        if (fail) {
          fail = false
          await wait(10)
          throw new Error("connect ECONNREFUSED")
        }
        return release(owner)
      })
    const instance = engine({
      store,
      pollIntervalMs: 20,
      notifier: quietNotifier({
        subscribe: async () => () => wait(50).then(() => undefined),
      }),
    })
    instance.register(flakyFirstAttempt("boot-retried"))

    const failedBoot = instance.boot().catch((error) => error)
    await wait(20)
    await instance.boot()
    expect(await failedBoot).toBeInstanceOf(Error)
    await wait(60)

    const handle = await instance.start({ workflowId: "boot-retried" })
    expect(handle.status).toEqual("succeeded")
  })
})

describe("shutdown aborting a step of a stored run", () => {
  it("hands the run over with the step running instead of failing it", async () => {
    const store = new MemoryStore()
    const compensated = jest.fn()
    let started!: () => void
    const firstCall = new Promise<void>((resolve) => (started = resolve))
    const instance = engine({
      store,
      pollIntervalMs: 20,
      // Releasing the wake claim takes a while, as over the network.
      notifier: quietNotifier({ releaseWake: () => wait(20) }),
    })
    instance.register(
      defineWorkflow({
        id: "aborted-on-shutdown",
        steps: [
          {
            id: "long",
            invoke: (ctx) =>
              new Promise((_, reject) => {
                started()
                ctx.signal.addEventListener("abort", () =>
                  reject(new Error("aborted by shutdown"))
                )
              }),
            compensate: async () => compensated(),
            options: { maxRetries: 2 },
          },
        ],
        options: { retentionTimeMs: 60_000 },
      })
    )

    const running = instance.start({
      workflowId: "aborted-on-shutdown",
      transactionId: "t",
    })
    await firstCall
    await instance.shutdown({ graceMs: 0 })
    await running.catch(() => undefined)

    const run = (await store.findRun("aborted-on-shutdown", "t", {
      steps: true,
    }))!
    expect(run.status).toEqual("running")
    expect(run.steps).toEqual([
      expect.objectContaining({
        stepId: "long",
        status: "running",
        attempt: 1,
      }),
    ])
    expect(compensated).not.toHaveBeenCalled()
  })
})
