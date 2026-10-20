import { defineWorkflow, waitStep } from "../definition/builder"
import { createEngine, Engine } from "../engine"
import { createOutbox, Outbox } from "../outbox/outbox"
import { MemoryStore } from "../store/memory/memory-store"

type Message = { name: string }

describe("outbox", () => {
  let store: MemoryStore
  let engine: Engine
  let outbox: Outbox
  let published: Message[][]
  let failPublish: boolean

  beforeEach(() => {
    store = new MemoryStore()
    published = []
    failPublish = false
    outbox = createOutbox(store, {
      publish: async (messages) => {
        if (failPublish) {
          throw new Error("transport down")
        }
        published.push(messages as Message[])
      },
      groupOf: (run) => run.context?.group as string | undefined,
      releases: (run) => !run.context?.child,
      republishIntervalMs: 20,
    })
    engine = createEngine({
      store,
      outbox,
      pollIntervalMs: 20,
      logger: { error: () => {}, warn: () => {} },
    })
  })

  afterEach(async () => {
    await engine.shutdown({ graceMs: 0 })
  })

  const emit =
    (...names: string[]) =>
    () =>
      outbox.stage(
        "g",
        names.map((name) => ({ name }))
      )

  it("discards the group of a summary run that failed on resume", async () => {
    const compiled = engine.register(
      defineWorkflow({
        id: "interrupted",
        steps: [{ id: "a", invoke: emit("a1") }],
        options: { durability: "summary" },
      })
    )
    await store.createRun(
      {
        id: "interrupted-run",
        workflowId: "interrupted",
        transactionId: "t",
        status: "running",
        durability: "summary",
        definitionHash: compiled.hash,
        input: {},
        context: { group: "g" },
        metadata: {},
        errors: [],
        flags: {},
        parentRunId: null,
        parentStepId: null,
        idempotent: false,
        retentionMs: 60_000,
      },
      { unique: true, idempotent: false },
      { owner: "dead", ttlMs: 1 }
    )
    const commit = jest.spyOn(store, "commit")

    const resumed = await engine.resume("interrupted-run", { force: true })

    expect(resumed.status).toEqual("failed")
    expect(commit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: "failed",
        outbox: { discardGroup: "g" },
      })
    )
  })

  it("publishes staged messages in order once the root run succeeds", async () => {
    engine.register(
      defineWorkflow({
        id: "ok",
        steps: [
          { id: "a", invoke: emit("a1", "a2") },
          { id: "b", invoke: emit("b1") },
        ],
      })
    )

    await engine.start({ workflowId: "ok", context: { group: "g" } })

    expect(published).toEqual([
      [{ name: "a1" }, { name: "a2" }, { name: "b1" }],
    ])
  })

  it("drops the group when the root run fails", async () => {
    engine.register(
      defineWorkflow({
        id: "failing",
        steps: [
          { id: "a", invoke: emit("a1") },
          {
            id: "b",
            invoke: async () => {
              throw new Error("boom")
            },
          },
        ],
        options: { durability: "full" },
      })
    )

    await engine.start({ workflowId: "failing", context: { group: "g" } })

    expect(published).toEqual([])
    expect(await store.claimOutbox("x", 100, 1000)).toEqual([])
  })

  it("drops the messages of an attempt that is retried", async () => {
    engine.register(
      defineWorkflow({
        id: "retry",
        steps: [
          {
            id: "a",
            invoke: async (ctx) => {
              await outbox.stage("g", [{ name: `attempt-${ctx.attempt}` }])
              if (ctx.attempt === 1) {
                throw new Error("again")
              }
              return "ok"
            },
            options: { maxRetries: 1 },
          },
        ],
        options: { durability: "full" },
      })
    )

    await engine.start({ workflowId: "retry", context: { group: "g" } })

    expect(published).toEqual([[{ name: "attempt-2" }]])
  })

  it("drops a compensated step's messages, but keeps a continued run's", async () => {
    engine.register(
      defineWorkflow({
        id: "child",
        steps: [
          { id: "c", invoke: emit("child") },
          {
            id: "fail",
            invoke: async () => {
              throw new Error("child failed")
            },
          },
        ],
      })
    )
    engine.register(
      defineWorkflow({
        id: "parent",
        steps: [
          { id: "p", invoke: emit("parent") },
          {
            id: "run-child",
            invoke: async (ctx) => {
              await engine
                .start({
                  workflowId: "child",
                  context: { group: "g", child: true },
                  parent: { runId: ctx.runId, stepId: ctx.stepId },
                })
                .catch(() => undefined)
              return "continued"
            },
          },
        ],
      })
    )

    await engine.start({ workflowId: "parent", context: { group: "g" } })

    expect(published).toEqual([[{ name: "parent" }]])
  })

  it("publishes early on release", async () => {
    engine.register(
      defineWorkflow({
        id: "early",
        steps: [
          { id: "a", invoke: emit("a1") },
          { id: "release", invoke: () => outbox.release("g") },
          { id: "b", invoke: emit("b1") },
        ],
        options: { durability: "full" },
      })
    )

    await engine.start({ workflowId: "early", context: { group: "g" } })

    expect(published).toEqual([[{ name: "a1" }], [{ name: "b1" }]])
  })

  it("publishes again after a failed publish, without failing the run", async () => {
    engine.register(
      defineWorkflow({
        id: "retry-publish",
        steps: [{ id: "a", invoke: emit("a1") }],
      })
    )
    await engine.boot()

    failPublish = true
    const handle = await engine.start({
      workflowId: "retry-publish",
      context: { group: "g" },
    })
    expect(handle.status).toEqual("succeeded")
    expect(published).toEqual([])

    failPublish = false
    const start = Date.now()
    while (!published.length && Date.now() - start < 2000) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    expect(published).toEqual([[{ name: "a1" }]])
  })

  it("stops retrying a message after the last attempt and logs it once", async () => {
    const warnings: string[] = []
    const deadStore = new MemoryStore()
    const deadOutbox = createOutbox(deadStore, {
      publish: async () => {
        throw new Error("transport down")
      },
      groupOf: (run) => run.context?.group as string | undefined,
      releases: () => true,
      republishIntervalMs: 5,
      maxPublishAttempts: 3,
      logger: { warn: (message) => warnings.push(message) },
    })
    const deadEngine = createEngine({
      store: deadStore,
      outbox: deadOutbox,
      pollIntervalMs: 5,
      logger: { error: () => {}, warn: () => {} },
    })
    try {
      deadEngine.register(
        defineWorkflow({
          id: "dead-publish",
          steps: [
            {
              id: "a",
              invoke: () => deadOutbox.stage("g", [{ name: "a1" }]),
            },
          ],
          options: { durability: "full" },
        })
      )
      await deadEngine.boot()
      await deadEngine.start({
        workflowId: "dead-publish",
        context: { group: "g" },
      })

      const start = Date.now()
      while (!warnings.length && Date.now() - start < 2000) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain("a1")
      expect(warnings[0]).toContain("transport down")
      expect(await deadStore.claimOutbox("x", 10, 1000)).toEqual([])
    } finally {
      await deadEngine.shutdown({ graceMs: 0 })
    }
  })

  describe("store round trips", () => {
    const spies = () => ({
      stage: jest.spyOn(store, "stageOutbox"),
      ready: jest.spyOn(store, "markOutboxReady"),
      claim: jest.spyOn(store, "claimOutbox"),
      deleteBy: jest.spyOn(store, "deleteOutbox"),
      deleteIds: jest.spyOn(store, "deleteOutboxIds"),
    })

    it("writes a stored run's messages with its commits and claims them in the final one", async () => {
      engine.register(
        defineWorkflow({
          id: "stored",
          steps: [
            { id: "a", invoke: emit("a1", "a2") },
            { id: "b", invoke: emit("b1") },
          ],
          options: { durability: "full" },
        })
      )
      const calls = spies()

      await engine.start({ workflowId: "stored", context: { group: "g" } })

      expect(published).toEqual([
        [{ name: "a1" }, { name: "a2" }, { name: "b1" }],
      ])
      expect(calls.stage).not.toHaveBeenCalled()
      expect(calls.claim).not.toHaveBeenCalled()
      expect(calls.ready).not.toHaveBeenCalled()
      await engine.shutdown({ graceMs: 0 })
      expect(calls.deleteIds).toHaveBeenCalledTimes(1)
      expect(await store.claimOutbox("x", 100, 1000)).toEqual([])
    })

    it("writes one row per step attempt, keeping the order messages were staged in", async () => {
      const emitEach =
        (...names: string[]) =>
        async () => {
          for (const name of names) {
            await outbox.stage("g", [{ name }])
          }
        }
      engine.register(
        defineWorkflow({
          id: "one-row-per-attempt",
          steps: [
            { id: "a", invoke: emitEach("a1", "a2", "a3") },
            { id: "b", invoke: emitEach("b1", "b2") },
          ],
          options: { durability: "full" },
        })
      )
      const commit = jest.spyOn(store, "commit")

      await engine.start({
        workflowId: "one-row-per-attempt",
        context: { group: "g" },
      })

      const staged = commit.mock.calls.flatMap(
        ([, changes]) => changes.outbox?.stage ?? []
      )
      expect(staged.map((row) => [row.stepId, row.messages])).toEqual([
        ["a", [{ name: "a1" }, { name: "a2" }, { name: "a3" }]],
        ["b", [{ name: "b1" }, { name: "b2" }]],
      ])
      expect(published).toEqual([
        [
          { name: "a1" },
          { name: "a2" },
          { name: "a3" },
          { name: "b1" },
          { name: "b2" },
        ],
      ])
    })

    it("does not reach the store for a run that is not stored", async () => {
      engine.register(
        defineWorkflow({
          id: "not-stored",
          steps: [{ id: "a", invoke: emit("a1") }],
        })
      )
      const calls = spies()

      await engine.start({ workflowId: "not-stored", context: { group: "g" } })

      expect(published).toEqual([[{ name: "a1" }]])
      for (const spy of Object.values(calls)) {
        expect(spy).not.toHaveBeenCalled()
      }
    })

    it("writes an async step's messages at once", async () => {
      engine.register(
        defineWorkflow({
          id: "async-stage",
          steps: [
            {
              id: "a",
              invoke: async () => {
                await outbox.stage("g", [{ name: "a1" }])
                return waitStep()
              },
              options: { async: true },
            },
          ],
          options: { retentionTimeMs: 60_000 },
        })
      )
      const calls = spies()

      const handle = await engine.start({
        workflowId: "async-stage",
        transactionId: "t",
        context: { group: "g" },
      })
      expect(handle.status).toEqual("waiting")
      expect(calls.stage).toHaveBeenCalledTimes(1)

      await engine.completeStep(
        { workflowId: "async-stage", transactionId: "t", stepId: "a" },
        { output: "ok" }
      )
      const start = Date.now()
      while (!published.length && Date.now() - start < 2000) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      expect(published).toEqual([[{ name: "a1" }]])
    })

    describe("across instances", () => {
      let other: Engine
      let otherOutbox: Outbox

      beforeEach(() => {
        otherOutbox = createOutbox(store, {
          publish: async (messages) => {
            published.push(messages as Message[])
          },
          groupOf: (run) => run.context?.group as string | undefined,
          releases: (run) => !run.context?.child,
          republishIntervalMs: 20,
        })
        other = createEngine({
          store,
          outbox: otherOutbox,
          pollIntervalMs: 20,
          logger: { error: () => {}, warn: () => {} },
        })
      })

      afterEach(async () => {
        await other.shutdown({ graceMs: 0 })
      })

      const asyncStaging = (box: () => Outbox) =>
        defineWorkflow({
          id: "async-retried",
          steps: [
            {
              id: "a",
              invoke: async (ctx) => {
                await box().stage("g", [{ name: `attempt-${ctx.attempt}` }])
                return waitStep()
              },
              options: { async: true, maxRetries: 1 },
            },
          ],
          options: { retentionTimeMs: 60_000 },
        })

      it("publishes the messages of a child that is not stored when its parent finishes on another instance", async () => {
        const child = (box: () => Outbox) =>
          defineWorkflow({
            id: "unstored-child",
            steps: [
              {
                id: "c",
                invoke: () => box().stage("g", [{ name: "child" }]),
              },
            ],
            options: { durability: "none" },
          })
        const parent = (instance: () => Engine) =>
          defineWorkflow({
            id: "stored-parent",
            steps: [
              {
                id: "run-child",
                invoke: async (ctx) =>
                  (
                    await instance().start({
                      workflowId: "unstored-child",
                      context: { group: "g", child: true },
                      parent: { runId: ctx.runId, stepId: ctx.stepId },
                    })
                  ).status,
              },
              {
                id: "confirm",
                invoke: async () => waitStep(),
                options: { async: true },
              },
            ],
            options: { retentionTimeMs: 60_000 },
          })
        engine.register(child(() => outbox))
        engine.register(parent(() => engine))
        other.register(child(() => otherOutbox))
        other.register(parent(() => other))

        const handle = await engine.start({
          workflowId: "stored-parent",
          transactionId: "t",
          context: { group: "g" },
        })
        expect(handle.status).toEqual("waiting")
        await other.completeStep(
          {
            workflowId: "stored-parent",
            transactionId: "t",
            stepId: "confirm",
          },
          { output: "ok" }
        )

        const start = Date.now()
        while (!published.length && Date.now() - start < 2000) {
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
        expect(published).toEqual([[{ name: "child" }]])
      })

      it("publishes on another instance what failed to publish on a server", async () => {
        const serverOutbox = createOutbox(store, {
          publish: async () => {
            throw new Error("transport down")
          },
          groupOf: (run) => run.context?.group as string | undefined,
          releases: () => true,
          republishIntervalMs: 20,
        })
        const server = createEngine({
          store,
          mode: "server",
          outbox: serverOutbox,
          pollIntervalMs: 20,
          logger: { error: () => {}, warn: () => {} },
        })
        try {
          server.register(
            defineWorkflow({
              id: "server-publish",
              steps: [
                {
                  id: "a",
                  invoke: () => serverOutbox.stage("g", [{ name: "a1" }]),
                },
              ],
            })
          )
          await server.boot()
          await other.boot()
          const handle = await server.start({
            workflowId: "server-publish",
            context: { group: "g" },
          })
          expect(handle.status).toEqual("succeeded")

          const start = Date.now()
          while (!published.length && Date.now() - start < 2000) {
            await new Promise((resolve) => setTimeout(resolve, 10))
          }
          expect(published).toEqual([[{ name: "a1" }]])
        } finally {
          await server.shutdown({ graceMs: 0 })
        }
      })

      it("drops the messages an attempt wrote on another instance when it is retried", async () => {
        engine.register(asyncStaging(() => outbox))
        other.register(asyncStaging(() => otherOutbox))
        const target = {
          workflowId: "async-retried",
          transactionId: "t",
          stepId: "a",
        }

        await engine.start({
          workflowId: "async-retried",
          transactionId: "t",
          context: { group: "g" },
        })
        await engine.shutdown({ graceMs: 0 })

        await other.boot()
        await other.failStep(target, { error: new Error("again") })
        const start = Date.now()
        let run = await other.findRun("async-retried", "t", { steps: true })
        while (
          !(
            run?.steps?.[0]?.attempt === 2 && run.steps[0].status === "waiting"
          ) &&
          Date.now() - start < 2000
        ) {
          await new Promise((resolve) => setTimeout(resolve, 10))
          run = await other.findRun("async-retried", "t", { steps: true })
        }
        console.log(
          JSON.stringify(run?.steps?.map((s) => [s.status, s.attempt])),
          run?.status,
          JSON.stringify((await store.inspect()).timers)
        )
        await other.completeStep(target, { output: "ok" })
        while (!published.length && Date.now() - start < 4000) {
          await new Promise((resolve) => setTimeout(resolve, 10))
        }

        expect(published).toEqual([[{ name: "attempt-2" }]])
      })
    })

    it("drops a retried attempt's messages without a store write when they were never written", async () => {
      engine.register(
        defineWorkflow({
          id: "retried",
          steps: [
            {
              id: "a",
              invoke: async (ctx) => {
                await outbox.stage("g", [{ name: `attempt-${ctx.attempt}` }])
                if (ctx.attempt === 1) {
                  throw new Error("again")
                }
                return "ok"
              },
              options: { maxRetries: 1 },
            },
          ],
          options: { durability: "full" },
        })
      )
      const calls = spies()

      await engine.start({ workflowId: "retried", context: { group: "g" } })

      expect(published).toEqual([[{ name: "attempt-2" }]])
      expect(calls.deleteBy).not.toHaveBeenCalled()
    })

    it("deletes the published messages of concurrent runs together", async () => {
      engine.register(
        defineWorkflow({
          id: "concurrent",
          steps: [
            {
              id: "a",
              invoke: (ctx) =>
                outbox.stage(ctx.context.group as string, [{ name: "a1" }]),
            },
          ],
          options: { durability: "full" },
        })
      )
      const calls = spies()

      await Promise.all(
        ["g1", "g2", "g3"].map((group) =>
          engine.start({ workflowId: "concurrent", context: { group } })
        )
      )
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(published).toHaveLength(3)
      expect(calls.deleteIds).toHaveBeenCalledTimes(1)
      expect(calls.deleteIds.mock.calls[0][0]).toHaveLength(3)
    })
  })
})
