import { defineWorkflow, StepSpec, waitStep } from "../../../definition/builder"
import { StepOptions, WorkflowOptions } from "../../../definition/types"
import { StepNotWaitingError } from "../../../errors"
import { Backend, Gate, Simulation } from "./index"

export const RETAINED: WorkflowOptions = { retentionTimeMs: 60 * 60_000 }

/**
 * A step whose handlers write to the simulation's journal. `run` decides the
 * output; it may wait on gates.
 */
export function journaled(
  sim: Simulation,
  id: string,
  options: {
    dependsOn?: string[]
    run?: (attempt: number) => unknown
    compensate?: boolean | ((attempt: number) => unknown)
    step?: StepOptions
  } = {}
): StepSpec {
  return {
    id,
    dependsOn: options.dependsOn,
    options: options.step,
    invoke: async (ctx) => {
      const entry = {
        runId: ctx.runId,
        stepId: id,
        action: "invoke" as const,
        attempt: ctx.attempt,
      }
      sim.record({ ...entry, phase: "start" })
      const output = await (options.run?.(ctx.attempt) ?? id)
      sim.record({ ...entry, phase: "end" })
      return output
    },
    compensate:
      options.compensate === false
        ? undefined
        : async (_input, ctx) => {
            const entry = {
              runId: ctx.runId,
              stepId: id,
              action: "compensate" as const,
              attempt: ctx.attempt,
            }
            sim.record({ ...entry, phase: "start" })
            if (typeof options.compensate === "function") {
              await options.compensate(ctx.attempt)
            }
            sim.record({ ...entry, phase: "end" })
          },
  }
}

export function invokes(sim: Simulation, runId: string, stepId: string) {
  return sim.journal.filter(
    (entry) =>
      entry.runId === runId &&
      entry.stepId === stepId &&
      entry.action === "invoke" &&
      entry.phase === "start"
  ).length
}

export function compensations(sim: Simulation, runId: string, stepId: string) {
  return sim.journal.filter(
    (entry) =>
      entry.runId === runId &&
      entry.stepId === stepId &&
      entry.action === "compensate" &&
      entry.phase === "end"
  ).length
}

export function compensationsStarted(
  sim: Simulation,
  runId: string,
  stepId: string
) {
  return sim.journal.filter(
    (entry) =>
      entry.runId === runId &&
      entry.stepId === stepId &&
      entry.action === "compensate" &&
      entry.phase === "start"
  ).length
}

/**
 * Starts a run on an instance without waiting for it: the instance may die
 * before it returns.
 */
export function startOn(
  instance: { engine: { start: Function } },
  workflowId: string,
  input?: unknown
) {
  const promise = instance.engine.start({ workflowId, input }) as Promise<any>
  promise.catch(() => undefined)
  return promise
}

export async function runIdOf(sim: Simulation, workflowId: string) {
  let runId: string | undefined
  await sim.until(async () => {
    const { runs } = await sim.backend.inspect()
    runId = runs.find((run) => run.workflowId === workflowId)?.id
    return !!runId
  })
  return runId!
}

export async function stepStatus(
  sim: Simulation,
  runId: string,
  stepId: string
) {
  const run = await sim.run(runId)
  return run?.steps.find((step) => step.stepId === stepId)?.status
}

/**
 * Scenarios every backend must survive. Each one creates its own simulation.
 */
export function describeFaultScenarios(
  name: string,
  makeBackend: () => Promise<Backend>
) {
  describe(`${name}: fault scenarios`, () => {
    let sim: Simulation

    beforeEach(async () => {
      sim = new Simulation(await makeBackend())
    })

    afterEach(async () => {
      await sim.close()
    })

    function parallelWorkflow(id: string, yGate: Gate, yRetries = 1) {
      return defineWorkflow({
        id,
        steps: [
          journaled(sim, "x", { dependsOn: [] }),
          journaled(sim, "y", {
            dependsOn: [],
            run: (attempt) => (attempt === 1 ? yGate.promise : "y"),
            step: { maxRetries: yRetries },
          }),
          journaled(sim, "z", { dependsOn: ["x", "y"] }),
        ],
        options: { ...RETAINED, durability: "full" },
      })
    }

    async function crashWhileYRuns(workflowId: string, yRetries?: number) {
      const yGate = new Gate()
      const a = sim.instance("A")
      const b = sim.instance("B")
      for (const instance of [a, b]) {
        instance.engine.register(parallelWorkflow(workflowId, yGate, yRetries))
      }
      await b.engine.boot()
      startOn(a, workflowId)
      const runId = await runIdOf(sim, workflowId)
      await sim.until(
        async () => (await stepStatus(sim, runId, "x")) === "succeeded"
      )
      a.crash()
      return { a, b, runId, yGate }
    }

    it("re-runs a step with retries left that was running when its instance died", async () => {
      const { runId } = await crashWhileYRuns("parallel-crash")

      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("succeeded")
      expect(invokes(sim, runId, "y")).toEqual(2)
      expect(invokes(sim, runId, "z")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("fails a step without retries that was running when its instance died, and compensates", async () => {
      const { runId } = await crashWhileYRuns("parallel-crash-no-retries", 0)

      await sim.settle()

      const run = await sim.run(runId)
      expect(run?.status).toEqual("compensated")
      expect(invokes(sim, runId, "y")).toEqual(1)
      expect(invokes(sim, runId, "z")).toEqual(0)
      expect(run?.errors[0].error.message).toContain('Step "y" was interrupted')
      expect(compensations(sim, runId, "x")).toEqual(1)
      expect(compensations(sim, runId, "y")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("fails a step that keeps stopping its instance once its retries are used up, and compensates", async () => {
      const instances = ["A", "B", "C", "D"].map((id) => sim.instance(id))
      for (const instance of instances) {
        instance.engine.register(
          defineWorkflow({
            id: "crash-loop",
            steps: [
              journaled(sim, "first"),
              journaled(sim, "poison", {
                run: () => new Promise(() => undefined),
                step: { maxRetries: 2 },
              }),
            ],
            options: { ...RETAINED, durability: "full" },
          })
        )
      }
      // Each instance dies at its first heartbeat after it started the
      // poison step's handler.
      for (const instance of instances) {
        instance.crashOn({
          method: "heartbeat",
          when: "before",
          match: () =>
            sim.journal.some(
              (entry) =>
                entry.stepId === "poison" &&
                entry.action === "invoke" &&
                entry.instance === instance.id
            ),
        })
      }
      await Promise.all(instances.slice(1).map((i) => i.engine.boot()))
      startOn(instances[0], "crash-loop")
      const runId = await runIdOf(sim, "crash-loop")

      await sim.settle()

      const run = await sim.run(runId)
      expect(run?.status).toEqual("compensated")
      expect(invokes(sim, runId, "poison")).toEqual(3)
      expect(run?.flags.interruptions).toEqual({ poison: 3 })
      expect(run?.errors[0].error.message).toContain(
        'Step "poison" was interrupted'
      )
      expect(compensations(sim, runId, "first")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("compensates a run whose instance died between storing a failed step and starting to compensate", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      for (const instance of [a, b]) {
        instance.engine.register(
          defineWorkflow({
            id: "fail-then-crash",
            steps: [
              journaled(sim, "first"),
              journaled(sim, "boom", {
                run: () => {
                  throw new Error("boom")
                },
              }),
            ],
            options: { ...RETAINED, durability: "full" },
          })
        )
      }
      a.crashOn({
        method: "commit",
        when: "before",
        match: ([, changes]) => changes?.status === "compensating",
      })
      await b.engine.boot()
      startOn(a, "fail-then-crash")
      const runId = await runIdOf(sim, "fail-then-crash")

      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("compensated")
      expect(compensations(sim, runId, "first")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("continues the parent of a child whose instance died after it finished", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      for (const instance of [a, b]) {
        instance.engine.register(
          defineWorkflow({
            id: "child",
            steps: [
              journaled(sim, "approve", {
                run: () => waitStep(),
                step: { async: true },
              }),
            ],
            result: () => "from-child",
          })
        )
        instance.engine.register(
          defineWorkflow({
            id: "parent",
            steps: [
              {
                id: "spawn",
                invoke: async (ctx) => {
                  await instance.engine.start({
                    workflowId: "child",
                    transactionId: `${ctx.transactionId}-child`,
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
              journaled(sim, "after"),
            ],
            options: RETAINED,
          })
        )
      }
      await b.engine.boot()
      const parent = await a.engine.start({ workflowId: "parent" })
      const childRunId = await runIdOf(sim, "child")
      await sim.until(
        async () => (await stepStatus(sim, childRunId, "approve")) === "waiting"
      )

      a.crashOn({
        method: "commit",
        when: "after",
        match: ([lease, changes]) =>
          lease.runId === childRunId && !!changes.finished,
      })
      void a.engine
        .completeStep(
          { runId: childRunId, stepId: "approve" },
          { output: "ok" }
        )
        .catch(() => undefined)
      await sim.until(
        async () =>
          (await stepStatus(sim, childRunId, "approve")) === "succeeded"
      )

      await sim.settle()

      expect((await sim.run(childRunId))?.status).toEqual("succeeded")
      expect((await sim.run(parent.runId))?.status).toEqual("succeeded")
      expect(invokes(sim, parent.runId, "after")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it.each([
      "claimDueTimers",
      "loadRun",
      "acquireLease",
      "requestStepRetry",
      "releaseLease",
      "commit",
    ])(
      "retries a step whose retry timer's instance died after %s",
      async (method) => {
        const a = sim.instance("A")
        const b = sim.instance("B")
        let failedAt: number | undefined
        const workflow = defineWorkflow({
          id: "retry-later",
          steps: [
            journaled(sim, "flaky", {
              run: (attempt) => {
                if (attempt === 1) {
                  failedAt = sim.backend.now()
                  throw new Error("first attempt fails")
                }
                return "ok"
              },
              step: { maxRetries: 2, retryIntervalMs: 200 },
            }),
          ],
          options: RETAINED,
        })
        a.engine.register(workflow)
        b.engine.register(workflow)
        // Dies at the first such call once the retry is due, if it makes one.
        a.crashOn({
          method,
          when: "after",
          match: () =>
            failedAt !== undefined && sim.backend.now() >= failedAt + 200,
        })
        startOn(a, "retry-later")
        const runId = await runIdOf(sim, "retry-later")
        await sim.until(
          async () => a.dead || (await sim.run(runId))?.status === "succeeded"
        )
        await b.engine.boot()

        await sim.settle()

        expect((await sim.run(runId))?.status).toEqual("succeeded")
        expect(await sim.violations()).toEqual([])
      }
    )

    it("re-runs a background step when the reaper that recovered it dies", async () => {
      const [a, b, c] = ["A", "B", "C"].map((id) => sim.instance(id))
      const workflow = defineWorkflow({
        id: "background",
        steps: [
          journaled(sim, "work", {
            run: (attempt) =>
              attempt === 1 ? new Promise(() => undefined) : "done",
            step: { async: true, maxRetries: 1 },
          }),
        ],
        options: RETAINED,
      })
      for (const instance of [a, b, c]) {
        instance.engine.register(workflow)
      }
      b.crashOn({ method: "recoverOrphanedSteps", when: "after" })
      const started = await a.engine.start({ workflowId: "background" })
      expect(started.status).toEqual("waiting")
      a.crash()
      await b.engine.boot()
      await sim.until(() => b.dead)
      await c.engine.boot()

      await sim.settle()

      expect((await sim.run(started.runId))?.status).toEqual("succeeded")
      expect(invokes(sim, started.runId, "work")).toEqual(2)
      expect(await sim.violations()).toEqual([])
    })

    it("does not re-run a live instance's background step after a database outage", async () => {
      const [a, b] = ["A", "B"].map((id) => sim.instance(id))
      const work = new Gate()
      const workflow = defineWorkflow({
        id: "outage",
        steps: [
          journaled(sim, "work", {
            run: () => work.promise.then(() => "done"),
            step: { async: true },
          }),
        ],
        options: RETAINED,
      })
      a.engine.register(workflow)
      b.engine.register(workflow)
      await a.engine.boot()
      const started = await b.engine.start({ workflowId: "outage" })
      expect(started.status).toEqual("waiting")
      await sim.advance(200)

      // Both lose the database for longer than the owner timeout, and the
      // reaper gets it back first.
      a.disconnect(1_000)
      b.disconnect(1_200)
      await sim.advance(1_600)
      work.resolve(undefined)
      await sim
        .until(
          async () => (await sim.run(started.runId))?.status === "succeeded",
          { maxMs: 5_000 }
        )
        .catch(() => undefined)

      expect((await sim.run(started.runId))?.status).toEqual("succeeded")
      expect(invokes(sim, started.runId, "work")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("resumes a waiting run that nothing would continue", async () => {
      const a = sim.instance("A")
      const compiled = a.engine.register(
        defineWorkflow({
          id: "stranded",
          steps: [journaled(sim, "first"), journaled(sim, "second")],
          options: RETAINED,
        })
      )
      // What a lost continuation leaves: parked, with a step ready to run and
      // nothing to wake it.
      const store = sim.backend.store
      const created = await store.createRun(
        {
          id: "wf_run_stranded",
          workflowId: "stranded",
          transactionId: "stranded",
          status: "running",
          durability: "full",
          definitionHash: compiled.hash,
          input: {},
          context: {},
          metadata: {},
          errors: [],
          flags: {},
          idempotent: false,
          retentionMs: RETAINED.retentionTimeMs,
        },
        { unique: true, idempotent: false },
        { owner: "gone", ttlMs: 60_000 }
      )
      if (created.kind !== "created") {
        throw new Error("Expected a new run")
      }
      await store.commit(created.lease!, {
        status: "waiting",
        steps: [
          {
            stepId: "first",
            status: "succeeded",
            attempt: 1,
            output: "first",
            compensateInput: "first",
          },
          { stepId: "second", status: "pending", attempt: 0 },
        ],
        releaseLease: true,
      })
      await a.engine.boot()

      await sim.settle()

      expect((await sim.run("wf_run_stranded"))?.status).toEqual("succeeded")
      expect(invokes(sim, "wf_run_stranded", "second")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("keeps the lease of a run that drains during a shutdown longer than a lease", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const slow = new Gate()
      const workflow = defineWorkflow({
        id: "drains",
        steps: [
          journaled(sim, "slow", { run: () => slow.promise }),
          journaled(sim, "next"),
        ],
        options: RETAINED,
      })
      a.engine.register(workflow)
      b.engine.register(workflow)
      await b.engine.boot()
      startOn(a, "drains")
      const runId = await runIdOf(sim, "drains")
      await sim.until(() => invokes(sim, runId, "slow") > 0)

      const stopped = a.engine.shutdown({ graceMs: 5_000 })
      await sim.advance(2_000)
      slow.resolve(undefined)
      await sim.settle()
      await stopped

      expect((await sim.run(runId))?.status).toEqual("succeeded")
      expect(invokes(sim, runId, "slow")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("keeps the lease of a run that compensates past its deadline", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const undo = new Gate()
      const workflow = defineWorkflow({
        id: "slow-undo",
        steps: [
          journaled(sim, "a", { compensate: () => undo.promise }),
          journaled(sim, "b", { run: () => new Promise(() => undefined) }),
        ],
        options: { ...RETAINED, timeoutMs: 100 },
      })
      a.engine.register(workflow)
      b.engine.register(workflow)
      await b.engine.boot()
      startOn(a, "slow-undo")
      const runId = await runIdOf(sim, "slow-undo")
      await sim.until(() => compensationsStarted(sim, runId, "a") > 0)

      // Several lease lifetimes go by while the compensation runs.
      await sim.advance(3_000)
      undo.resolve(undefined)
      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("compensated")
      expect(compensationsStarted(sim, runId, "a")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it.each([-5_000, 5_000])(
      "times a run out on the store's clock when the instance's is %d ms off",
      async (skewMs) => {
        const a = sim.instance("A")
        a.setSkew(skewMs)
        a.engine.register(
          defineWorkflow({
            id: "deadline",
            steps: [
              journaled(sim, "confirm", {
                run: () => waitStep(),
                step: { async: true },
              }),
            ],
            options: { ...RETAINED, timeoutMs: 1_000 },
          })
        )
        const startedAt = sim.backend.now()
        const started = await a.engine.start({ workflowId: "deadline" })
        expect(started.status).toEqual("waiting")

        await sim.until(
          async () => (await sim.run(started.runId))?.status === "compensated",
          { maxMs: 10_000 }
        )

        const run = (await sim.run(started.runId))!
        expect(run.flags.timedOut).toBe(true)
        expect(new Date(run.finishedAt!).getTime() - startedAt).toBeLessThan(
          2_000
        )
        expect(compensations(sim, started.runId, "confirm")).toEqual(1)
        expect(await sim.violations()).toEqual([])
      }
    )

    it("compensates a step that was running when its instance died, on cancel", async () => {
      const { b, runId } = await crashWhileYRuns("parallel-crash-cancel")
      await sim.settle(2_000)

      await b.engine.cancel({ runId })
      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("cancelled")
      expect(compensations(sim, runId, "x")).toEqual(1)
      expect(compensations(sim, runId, "y")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("compensates a step that was running when its instance died, when the run was cancelled before the takeover", async () => {
      const { b, runId } = await crashWhileYRuns(
        "parallel-crash-cancelled-before"
      )

      await b.engine.cancel({ runId })
      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("cancelled")
      expect(invokes(sim, runId, "y")).toEqual(1)
      expect(compensations(sim, runId, "x")).toEqual(1)
      expect(compensations(sim, runId, "y")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("retries a step whose retry falls due while the run's executor is busy", async () => {
      const a = sim.instance("A")
      const slow = new Gate()
      a.engine.register(
        defineWorkflow({
          id: "retry-while-busy",
          steps: [
            journaled(sim, "confirm", {
              run: () => waitStep(),
              step: { async: true, maxRetries: 1 },
            }),
            journaled(sim, "slow", { run: () => slow.promise }),
          ],
          options: RETAINED,
        })
      )
      const started = startOn(a, "retry-while-busy")
      const runId = await runIdOf(sim, "retry-while-busy")
      await sim.until(
        async () => (await stepStatus(sim, runId, "confirm")) === "waiting"
      )

      await a.engine.failStep({ runId, stepId: "confirm" }, new Error("late"))
      await sim.settle(1_000)
      slow.resolve("done")
      await started

      await sim.until(async () => {
        const step = (await sim.run(runId))?.steps.find(
          (s) => s.stepId === "confirm"
        )
        return step?.status === "waiting" && step.attempt === 2
      })
      expect(invokes(sim, runId, "confirm")).toEqual(2)
    })

    it("retries a step whose retry's checkpoint failed while the run's executor was busy, without running a sibling twice at once", async () => {
      const a = sim.instance("A")
      const slow = new Gate()
      a.engine.register(
        defineWorkflow({
          id: "busy-retry-checkpoint-fails",
          steps: [
            journaled(sim, "flaky", {
              run: (attempt) => {
                if (attempt === 1) {
                  throw new Error("flaky")
                }
                return "ok"
              },
              step: { maxRetries: 2, retryIntervalMs: 100 },
            }),
            journaled(sim, "slow", {
              dependsOn: [],
              run: () => slow.promise,
              step: { maxRetries: 1 },
            }),
          ],
          options: RETAINED,
        })
      )
      a.dropOn({
        method: "commit",
        when: "before",
        match: ([, changes]) =>
          changes.steps?.some(
            (step: any) =>
              step.stepId === "flaky" &&
              step.attempt === 2 &&
              step.status === "running"
          ),
      })
      startOn(a, "busy-retry-checkpoint-fails")
      const runId = await runIdOf(sim, "busy-retry-checkpoint-fails")
      await sim.until(
        async () =>
          (await stepStatus(sim, runId, "flaky")) === "retry_scheduled"
      )
      await sim.settle(1_000)

      slow.resolve("done")
      await sim.settle()

      expect((await sim.run(runId))?.status).toEqual("succeeded")
      const slowRuns = sim.journal.filter(
        (entry) => entry.runId === runId && entry.stepId === "slow"
      )
      let running = 0
      for (const entry of slowRuns) {
        running += entry.phase === "start" ? 1 : -1
        expect(running).toBeLessThanOrEqual(1)
      }
      expect(await sim.violations()).toEqual([])
    })

    it("cancels a run whose cancel arrived while its last step ran", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const last = new Gate()
      for (const instance of [a, b]) {
        instance.engine.register(
          defineWorkflow({
            id: "cancel-last-stretch",
            steps: [
              journaled(sim, "x"),
              journaled(sim, "last", { run: () => last.promise }),
            ],
            options: RETAINED,
          })
        )
      }
      await b.engine.boot()
      startOn(a, "cancel-last-stretch")
      const runId = await runIdOf(sim, "cancel-last-stretch")
      await sim.until(
        async () => (await stepStatus(sim, runId, "last")) === "running"
      )

      await b.engine.cancel({ runId })
      last.resolve("done")
      await sim
        .until(async () => (await sim.run(runId))?.status === "cancelled", {
          maxMs: 5_000,
        })
        .catch(() => undefined)

      expect((await sim.run(runId))?.status).toEqual("cancelled")
      expect(compensations(sim, runId, "x")).toEqual(1)
      expect(compensations(sim, runId, "last")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("rejects a completion for an earlier attempt of the step", async () => {
      const a = sim.instance("A")
      a.engine.register(
        defineWorkflow({
          id: "stale-attempt",
          steps: [
            journaled(sim, "confirm", {
              run: () => waitStep(),
              step: { async: true, maxRetries: 1 },
            }),
          ],
          options: RETAINED,
        })
      )
      const { runId } = await a.engine.start({ workflowId: "stale-attempt" })
      await a.engine.failStep({ runId, stepId: "confirm" }, new Error("late"))
      await sim.until(async () => {
        const step = (await sim.run(runId))?.steps.find(
          (s) => s.stepId === "confirm"
        )
        return step?.status === "waiting" && step.attempt === 2
      })

      await expect(
        a.engine.completeStep(
          { runId, stepId: "confirm", attempt: 1 },
          { output: "stale" }
        )
      ).rejects.toThrow(StepNotWaitingError)
      const step = (await sim.run(runId))!.steps.find(
        (s) => s.stepId === "confirm"
      )
      expect(step).toEqual(
        expect.objectContaining({ status: "waiting", attempt: 2 })
      )

      await a.engine.completeStep(
        { runId, stepId: "confirm", attempt: 2 },
        { output: "ok" }
      )
      await sim.until(
        async () => (await sim.run(runId))?.status === "succeeded"
      )
      expect(await sim.violations()).toEqual([])
    })

    it("does not let the child of an earlier attempt complete its parent's step", async () => {
      const a = sim.instance("A")
      a.engine.register(
        defineWorkflow({
          id: "attempt-child",
          steps: [
            journaled(sim, "approve", {
              run: () => waitStep(),
              step: { async: true },
            }),
          ],
          result: ({ results }) => results.get("approve"),
          options: RETAINED,
        })
      )
      a.engine.register(
        defineWorkflow({
          id: "attempt-parent",
          steps: [
            {
              id: "spawn",
              invoke: async (ctx) => {
                await a.engine.start({
                  workflowId: "attempt-child",
                  transactionId: `${ctx.transactionId}-child-${ctx.attempt}`,
                  parent: {
                    runId: ctx.runId,
                    stepId: ctx.stepId,
                    completeStep: true,
                  },
                })
                return waitStep()
              },
              options: { async: true, nested: true, maxRetries: 1 },
            },
          ],
          options: RETAINED,
        })
      )
      const parent = await a.engine.start({ workflowId: "attempt-parent" })
      const child = async (attempt: number) => {
        let runId: string | undefined
        await sim.until(async () => {
          const { runs } = await sim.backend.inspect()
          runId = runs.find(
            (run) =>
              run.transactionId ===
                `${parent.transactionId}-child-${attempt}` &&
              run.steps.some(
                (s) => s.stepId === "approve" && s.status === "waiting"
              )
          )?.id
          return !!runId
        })
        return runId!
      }
      const first = await child(1)
      await a.engine.failStep(
        { runId: parent.runId, stepId: "spawn" },
        new Error("retry")
      )
      const second = await child(2)

      await a.engine.completeStep(
        { runId: first, stepId: "approve" },
        { output: "first" }
      )
      await sim.until(
        async () => (await sim.run(first))?.status === "succeeded"
      )
      await sim.settle(500)
      expect(
        (await sim.run(parent.runId))!.steps.find((s) => s.stepId === "spawn")
      ).toEqual(expect.objectContaining({ status: "waiting", attempt: 2 }))

      await a.engine.completeStep(
        { runId: second, stepId: "approve" },
        { output: "second" }
      )
      await sim.until(
        async () => (await sim.run(parent.runId))?.status === "succeeded"
      )
      expect(
        (await sim.run(parent.runId))!.steps.find((s) => s.stepId === "spawn")
          ?.output
      ).toEqual("second")
    })

    it("compensates a waiting step on cancel and rejects its later completion", async () => {
      const a = sim.instance("A")
      a.engine.register(
        defineWorkflow({
          id: "cancel-waiting",
          steps: [
            journaled(sim, "confirm", {
              run: () => waitStep(),
              step: { async: true },
            }),
          ],
          options: RETAINED,
        })
      )
      const { runId } = await a.engine.start({ workflowId: "cancel-waiting" })
      await a.engine.cancel({ runId })
      await sim.until(
        async () => (await sim.run(runId))?.status === "cancelled"
      )
      expect(compensations(sim, runId, "confirm")).toEqual(1)

      await expect(
        a.engine.completeStep({ runId, stepId: "confirm" }, { output: "late" })
      ).rejects.toThrow(StepNotWaitingError)
      await sim.settle(500)
      expect((await sim.run(runId))?.status).toEqual("cancelled")
      expect(await sim.violations()).toEqual([])
    })

    it("compensates a waiting step when a sibling fails", async () => {
      const a = sim.instance("A")
      const fail = new Gate()
      a.engine.register(
        defineWorkflow({
          id: "sibling-fails",
          steps: [
            journaled(sim, "confirm", {
              run: () => waitStep(),
              step: { async: true },
            }),
            journaled(sim, "boom", {
              dependsOn: [],
              run: async () => {
                await fail.promise
                throw new Error("boom")
              },
            }),
          ],
          options: RETAINED,
        })
      )
      const started = startOn(a, "sibling-fails")
      const runId = await runIdOf(sim, "sibling-fails")
      await sim.until(
        async () => (await stepStatus(sim, runId, "confirm")) === "waiting"
      )
      fail.resolve(undefined)
      await started
      await sim.until(async () =>
        ["failed", "compensated"].includes((await sim.run(runId))?.status ?? "")
      )
      expect(compensations(sim, runId, "confirm")).toEqual(1)
      await expect(
        a.engine.completeStep({ runId, stepId: "confirm" }, { output: "late" })
      ).rejects.toThrow(StepNotWaitingError)
    })

    it("compensates a step another instance completed with its output, when a sibling then fails", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const fail = new Gate()
      const compensatedWith: unknown[] = []
      for (const instance of [a, b]) {
        instance.engine.register(
          defineWorkflow({
            id: "completed-then-sibling-fails",
            steps: [
              {
                id: "ship",
                options: { async: true },
                invoke: async () => waitStep(),
                compensate: async (input) => {
                  compensatedWith.push(input)
                },
              },
              journaled(sim, "boom", {
                dependsOn: [],
                run: async () => {
                  await fail.promise
                  throw new Error("boom")
                },
              }),
            ],
            options: RETAINED,
          })
        )
      }
      startOn(a, "completed-then-sibling-fails")
      const runId = await runIdOf(sim, "completed-then-sibling-fails")
      await sim.until(
        async () => (await stepStatus(sim, runId, "ship")) === "waiting"
      )

      await b.engine.completeStep(
        { runId, stepId: "ship" },
        { output: "shipment-1" }
      )
      fail.resolve(undefined)
      await sim.until(async () =>
        ["failed", "compensated"].includes((await sim.run(runId))?.status ?? "")
      )

      expect(compensatedWith).toEqual(["shipment-1"])
      expect(await sim.violations()).toEqual([])
    })

    function shipsInBackground(
      id: string,
      shipped: Gate,
      compensatedWith: unknown[],
      sibling?: StepSpec
    ) {
      return defineWorkflow({
        id,
        steps: [
          {
            id: "ship",
            options: { async: true },
            invoke: async () => {
              await shipped.promise
              return "shipment-1"
            },
            compensate: async (input) => {
              compensatedWith.push(input)
            },
          },
          ...(sibling ? [sibling] : []),
        ],
        options: RETAINED,
      })
    }

    it("compensates a background step with the output its handler returns after a sibling failed", async () => {
      const a = sim.instance("A")
      const shipped = new Gate()
      const compensatedWith: unknown[] = []
      a.engine.register(
        shipsInBackground(
          "background-then-sibling-fails",
          shipped,
          compensatedWith,
          {
            id: "boom",
            dependsOn: [],
            invoke: async () => {
              throw new Error("boom")
            },
          }
        )
      )
      startOn(a, "background-then-sibling-fails")
      const runId = await runIdOf(sim, "background-then-sibling-fails")
      await sim.until(
        async () => (await sim.run(runId))?.status === "compensating"
      )

      shipped.resolve(undefined)
      await sim.until(async () =>
        ["failed", "compensated"].includes((await sim.run(runId))?.status ?? "")
      )

      expect(compensatedWith).toEqual(["shipment-1"])
      expect(await sim.violations()).toEqual([])
    })

    it("compensates a background step with the output its handler returns after another instance cancelled the run", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const shipped = new Gate()
      const compensatedWith: unknown[] = []
      for (const instance of [a, b]) {
        instance.engine.register(
          shipsInBackground(
            "background-then-cancelled",
            shipped,
            compensatedWith
          )
        )
      }
      await b.engine.boot()
      const { runId } = await a.engine.start({
        workflowId: "background-then-cancelled",
      })
      await b.engine.cancel({ runId })
      await sim.until(
        async () => (await stepStatus(sim, runId, "ship")) === "compensating"
      )

      shipped.resolve(undefined)
      await sim.until(
        async () => (await sim.run(runId))?.status === "cancelled"
      )

      expect(compensatedWith).toEqual(["shipment-1"])
      expect(await sim.violations()).toEqual([])
    })

    it("cancels a running child when its parent is cancelled", async () => {
      const a = sim.instance("A")
      a.engine.register(
        defineWorkflow({
          id: "cancel-child",
          steps: [
            journaled(sim, "approve", {
              run: () => waitStep(),
              step: { async: true },
            }),
          ],
          options: RETAINED,
        })
      )
      a.engine.register(
        defineWorkflow({
          id: "cancel-parent",
          steps: [
            {
              id: "spawn",
              invoke: async (ctx) => {
                await a.engine.start({
                  workflowId: "cancel-child",
                  transactionId: `${ctx.transactionId}-child`,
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
          ],
          options: RETAINED,
        })
      )
      const parent = await a.engine.start({ workflowId: "cancel-parent" })
      const childRunId = await runIdOf(sim, "cancel-child")
      await sim.until(
        async () => (await stepStatus(sim, childRunId, "approve")) === "waiting"
      )

      await a.engine.cancel({ runId: parent.runId })
      await sim.until(
        async () => (await sim.run(parent.runId))?.status === "cancelled"
      )
      await sim.until(
        async () => (await sim.run(childRunId))?.status === "cancelled"
      )
      expect(compensations(sim, childRunId, "approve")).toEqual(1)
      expect(await sim.violations()).toEqual([])
    })

    it("retries a failed compensation when an operator asks, and keeps the run until then", async () => {
      const a = sim.instance("A")
      let broken = true
      a.engine.register(
        defineWorkflow({
          id: "compensation-retry",
          steps: [
            journaled(sim, "x", {
              compensate: () => {
                if (broken) {
                  throw new Error("still broken")
                }
              },
            }),
            journaled(sim, "boom", {
              run: () => {
                throw new Error("boom")
              },
            }),
          ],
          options: { durability: "full" },
        })
      )
      const { runId } = await a.engine.start({
        workflowId: "compensation-retry",
      })
      await sim.until(async () => (await sim.run(runId))?.status === "failed")
      expect(await stepStatus(sim, runId, "x")).toEqual("compensation_failed")

      broken = false
      await a.engine.retryCompensation({ runId })
      await sim.until(
        async () => (await sim.run(runId))?.status === "compensated"
      )
      expect(compensations(sim, runId, "x")).toEqual(1)
      expect(compensationsStarted(sim, runId, "x")).toEqual(2)
      expect(await sim.violations()).toEqual([])
    })

    it("retries a compensation by its own policy", async () => {
      const a = sim.instance("A")
      a.engine.register(
        defineWorkflow({
          id: "compensation-policy",
          steps: [
            journaled(sim, "x", {
              compensate: (attempt) => {
                if (attempt < 3) {
                  throw new Error("not yet")
                }
              },
              step: { compensation: { maxRetries: 2 } },
            }),
            journaled(sim, "boom", {
              run: () => {
                throw new Error("boom")
              },
            }),
          ],
          options: RETAINED,
        })
      )
      const { runId } = await a.engine.start({
        workflowId: "compensation-policy",
      })
      await sim.until(async () =>
        ["failed", "compensated"].includes((await sim.run(runId))?.status ?? "")
      )
      expect((await sim.run(runId))?.status).toEqual("compensated")
      expect(compensationsStarted(sim, runId, "x")).toEqual(3)
    })

    it.each([
      [
        "cannot be stored",
        () => {
          const circular: Record<string, unknown> = {}
          circular.self = circular
          return circular
        },
        "StepOutputNotSerializableError",
      ],
      ["is too large", () => "x".repeat(2_000), "StepOutputTooLargeError"],
    ])(
      "fails a step permanently when its output %s",
      async (_, output, errorName) => {
        const a = sim.instance("A", { maxStepOutputBytes: 1_000 })
        a.engine.register(
          defineWorkflow({
            id: "bad-output",
            steps: [
              journaled(sim, "before"),
              journaled(sim, "x", { run: output, compensate: false }),
              journaled(sim, "after"),
            ],
            options: RETAINED,
          })
        )
        const started = startOn(a, "bad-output")
        const runId = await runIdOf(sim, "bad-output")
        await started.catch(() => undefined)
        await sim.until(async () =>
          isFinalRunStatusName((await sim.run(runId))?.status)
        )
        const run = (await sim.run(runId))!
        expect(run.status).toEqual("compensated")
        expect(run.steps.find((s) => s.stepId === "x")).toEqual(
          expect.objectContaining({
            status: "compensated",
            error: expect.objectContaining({ name: errorName }),
          })
        )
        expect(invokes(sim, runId, "x")).toEqual(1)
        expect(invokes(sim, runId, "after")).toEqual(0)
        expect(compensations(sim, runId, "before")).toEqual(1)
      }
    )

    it("leaves a run to an instance with its definition when another completes a step", async () => {
      const a = sim.instance("A")
      const b = sim.instance("B")
      const confirm = () =>
        journaled(sim, "confirm", {
          run: () => waitStep(),
          step: { async: true },
        })
      a.engine.register(
        defineWorkflow({
          id: "versioned",
          steps: [confirm(), journaled(sim, "after")],
          options: RETAINED,
        })
      )
      b.engine.register(
        defineWorkflow({
          id: "versioned",
          steps: [confirm(), journaled(sim, "after"), journaled(sim, "extra")],
          options: RETAINED,
        })
      )
      await a.engine.boot()
      await b.engine.boot()
      const { runId } = await a.engine.start({ workflowId: "versioned" })

      await b.engine.completeStep(
        { runId, stepId: "confirm" },
        { output: "ok" }
      )
      await sim.until(
        async () => (await sim.run(runId))?.status === "succeeded"
      )
      expect(
        sim.journal
          .filter((entry) => entry.runId === runId && entry.phase === "start")
          .map((entry) => [entry.stepId, entry.instance])
      ).toEqual([
        ["confirm", "A"],
        ["after", "A"],
      ])
    })

    it("loads a lazy workflow to continue its run on an instance that never ran it", async () => {
      const gate = new Gate()
      const lazy = () =>
        defineWorkflow({
          id: "lazy",
          steps: [
            journaled(sim, "x", {
              run: (attempt) => (attempt === 1 ? gate.promise : "x"),
              step: { maxRetries: 1 },
            }),
            journaled(sim, "after"),
          ],
          options: RETAINED,
        })
      const a = sim.instance("A")
      const b = sim.instance("B")
      a.engine.register(lazy())
      const loaded: string[] = []
      b.engine.setWorkflowLoader({
        ids: () => ["lazy"],
        load: (workflowId) => {
          loaded.push(workflowId)
          if (!b.engine.registry.has(workflowId)) {
            b.engine.register(lazy())
          }
        },
      })
      await b.engine.boot()

      startOn(a, "lazy")
      const runId = await runIdOf(sim, "lazy")
      await sim.until(
        async () => (await stepStatus(sim, runId, "x")) === "running"
      )
      a.crash()

      await sim.until(
        async () => (await sim.run(runId))?.status === "succeeded",
        { maxMs: 10_000 }
      )
      expect(loaded).toContain("lazy")
      expect(invokes(sim, runId, "after")).toEqual(1)
    })

    it("gives the caller the outcome of a run whose checkpoint failed, not the error", async () => {
      const workflow = defineWorkflow({
        id: "checkpoint-fails",
        steps: [
          journaled(sim, "x", { step: { maxRetries: 1 } }),
          journaled(sim, "y"),
        ],
        options: { ...RETAINED, durability: "full" },
      })
      const a = sim.instance("A")
      a.engine.register(workflow)
      a.dropOn({ method: "commit", when: "before", skip: 1 })

      let outcome: { handle?: any; error?: unknown } | undefined
      a.engine.start({ workflowId: "checkpoint-fails" }).then(
        (handle) => (outcome = { handle }),
        (error) => (outcome = { error })
      )
      await sim.until(async () => !!outcome)

      expect(outcome?.error).toBeUndefined()
      expect(outcome?.handle.status).toEqual("succeeded")
      expect(invokes(sim, outcome?.handle.runId, "y")).toEqual(1)
    })

    it("finishes a summary run whose final commit failed once, without failing it", async () => {
      const workflow = defineWorkflow({
        id: "summary-final-fails",
        steps: [journaled(sim, "x"), journaled(sim, "y")],
        options: { ...RETAINED, durability: "summary" },
      })
      const a = sim.instance("A")
      a.engine.register(workflow)
      a.dropOn({
        method: "commit",
        when: "before",
        match: ([, changes]) => changes?.status === "succeeded",
      })

      let outcome: { handle?: any; error?: unknown } | undefined
      a.engine.start({ workflowId: "summary-final-fails" }).then(
        (handle) => (outcome = { handle }),
        (error) => (outcome = { error })
      )
      await sim.until(async () => !!outcome, { maxMs: 10_000 })

      expect(outcome?.error).toBeUndefined()
      expect(outcome?.handle.status).toEqual("succeeded")
      expect((await sim.run(outcome?.handle.runId))?.status).toEqual(
        "succeeded"
      )
      expect(invokes(sim, outcome?.handle.runId, "y")).toEqual(1)
    })

    it("retries a step whose retry's checkpoint failed once, instead of failing it", async () => {
      const workflow = defineWorkflow({
        id: "retry-checkpoint-fails",
        steps: [
          journaled(sim, "flaky", {
            run: (attempt) => {
              if (attempt === 1) {
                throw new Error("flaky")
              }
              return "ok"
            },
            step: { maxRetries: 2 },
          }),
        ],
        options: { ...RETAINED, durability: "full" },
      })
      const a = sim.instance("A")
      a.engine.register(workflow)
      a.dropOn({
        method: "commit",
        when: "before",
        match: ([, changes]) =>
          changes.steps?.some(
            (step: any) => step.stepId === "flaky" && step.attempt === 2
          ),
      })

      startOn(a, "retry-checkpoint-fails")
      const runId = await runIdOf(sim, "retry-checkpoint-fails")
      await sim.until(async () =>
        ["succeeded", "failed", "compensated"].includes(
          (await sim.run(runId))?.status ?? ""
        )
      )

      expect((await sim.run(runId))?.status).toEqual("succeeded")
      expect(invokes(sim, runId, "flaky")).toEqual(2)
      expect(await sim.violations()).toEqual([])
    })

    it("keeps a memoised value of a stored run across a crash", async () => {
      const gate = new Gate()
      let computed = 0
      const memoised = (memo: Map<string, unknown>) => {
        if (!memo.has("pick")) {
          memo.set("pick", Promise.resolve(++computed))
        }
        return memo.get("pick")
      }
      const workflow = defineWorkflow({
        id: "memo-crash",
        steps: [
          { id: "x", invoke: async (ctx) => await memoised(ctx.memo) },
          {
            id: "y",
            options: { maxRetries: 1 },
            invoke: async (ctx) => {
              const value = await memoised(ctx.memo)
              if (ctx.attempt === 1) {
                await gate.promise
              }
              return value
            },
          },
        ],
        options: { ...RETAINED, durability: "full" },
      })
      const a = sim.instance("A")
      const b = sim.instance("B")
      a.engine.register(workflow)
      b.engine.register(workflow)
      await b.engine.boot()

      startOn(a, "memo-crash")
      const runId = await runIdOf(sim, "memo-crash")
      await sim.until(
        async () => (await stepStatus(sim, runId, "y")) === "running"
      )
      a.crash()

      await sim.until(
        async () => (await sim.run(runId))?.status === "succeeded",
        { maxMs: 10_000 }
      )
      const run = await sim.run(runId)
      expect(run?.steps.map((step) => step.output)).toEqual([1, 1])
      expect(computed).toEqual(1)
    })
  })
}

function isFinalRunStatusName(status: string | undefined) {
  return ["succeeded", "compensated", "cancelled", "failed"].includes(
    status ?? ""
  )
}
