import { LeaseLostError } from "../../../errors"
import { Lease, Store } from "../../../store/store"
import { claimAll, Conformance, newRun, resumeTimer } from "./helpers"

export function stepsConformance(t: Conformance) {
  describe("steps", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const output = (value: unknown) => ({
      kind: "output" as const,
      output: value,
      compensateInput: value,
    })

    it("upserts step rows and tells output apart from no output", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [
          { stepId: "a", status: "running", attempt: 1 },
          {
            stepId: "b",
            status: "succeeded",
            attempt: 1,
            output: undefined,
            compensateInput: { id: 1 },
          },
        ],
      })
      await store.commit(lease!, {
        steps: [
          {
            stepId: "a",
            status: "succeeded",
            attempt: 1,
            output: { when: new Date("2026-02-01T00:00:00.000Z") },
            compensateInput: null,
            startedAt: new Date("2026-02-01T00:00:00.000Z"),
          },
        ],
      })

      const loaded = await store.loadRun(run.id, { steps: true })
      const byId = Object.fromEntries(loaded!.steps!.map((s) => [s.stepId, s]))
      expect(byId.a.status).toEqual("succeeded")
      expect(byId.a.output).toEqual({
        when: new Date("2026-02-01T00:00:00.000Z"),
      })
      expect(new Date(byId.a.startedAt!).toISOString()).toEqual(
        "2026-02-01T00:00:00.000Z"
      )
      expect(byId.b.output).toBeUndefined()
      expect(byId.b.compensateInput).toEqual({ id: 1 })
    })

    it("keeps a null output and compensate input apart from none", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [
          {
            stepId: "a",
            status: "succeeded",
            attempt: 1,
            output: null,
            compensateInput: null,
          },
          {
            stepId: "b",
            status: "succeeded",
            attempt: 1,
            output: null,
            compensateInput: { id: 1 },
          },
        ],
      })

      const loaded = await store.loadRun(run.id, { steps: true })
      const byId = Object.fromEntries(loaded!.steps!.map((s) => [s.stepId, s]))
      expect(byId.a.output).toBeNull()
      expect(byId.a.compensateInput).toBeNull()
      expect(byId.b.output).toBeNull()
      expect(byId.b.compensateInput).toEqual({ id: 1 })
    })

    it("keeps an attempt's stored output when the step is written again without one", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "waiting", attempt: 1 }],
      })
      await store.completeWaitingStep(run.id, "a", output({ id: "shipment" }))

      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "compensating", attempt: 1 }],
      })
      const loaded = await store.loadRun(run.id, { steps: true })
      const byId = Object.fromEntries(loaded!.steps!.map((s) => [s.stepId, s]))
      expect(byId.a.status).toEqual("compensating")
      expect(byId.a.output).toEqual({ id: "shipment" })
      expect(byId.a.compensateInput).toEqual({ id: "shipment" })
    })

    it("round-trips a compensate input that equals the output without storing it twice", async () => {
      const { run, lease } = await t.created()
      const payload = { id: 1, nested: { ok: true } }
      await store.commit(lease!, {
        steps: [
          {
            stepId: "a",
            status: "succeeded",
            attempt: 1,
            output: payload,
            compensateInput: { ...payload, nested: { ok: true } },
          },
          { stepId: "confirm", status: "waiting", attempt: 1 },
        ],
      })
      await store.completeWaitingStep(run.id, "confirm", output("same"))

      const loaded = await store.loadRun(run.id, { steps: true })
      const byId = Object.fromEntries(loaded!.steps!.map((s) => [s.stepId, s]))
      expect(byId.a.output).toEqual(payload)
      expect(byId.a.compensateInput).toEqual(payload)
      expect(byId.confirm.output).toEqual("same")
      expect(byId.confirm.compensateInput).toEqual("same")
    })

    it("completes a waiting step exactly once, without a lease", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "confirm", status: "waiting", attempt: 1 }],
      })

      const results = await Promise.all([
        store.completeWaitingStep(run.id, "confirm", output(1)),
        store.completeWaitingStep(run.id, "confirm", output(2)),
      ])
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect(results.find((r) => !r.ok)!.status).toEqual("succeeded")
    })

    it("completes a waiting step only for the expected attempt and owner", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "waiting", attempt: 2, owner: "w" }],
      })

      expect(
        await store.completeWaitingStep(run.id, "a", output(1), undefined, {
          attempt: 1,
        })
      ).toEqual({ ok: false, status: "waiting" })
      expect(
        await store.completeWaitingStep(run.id, "a", output(1), undefined, {
          attempt: 2,
          owner: "other",
        })
      ).toEqual({ ok: false, status: "waiting" })

      const result = await store.completeWaitingStep(
        run.id,
        "a",
        output(1),
        undefined,
        { attempt: 2, owner: "w" }
      )
      expect(result.ok).toBe(true)
      expect(result.status).toEqual("succeeded")
    })

    it("records an outside failure for the executor to apply", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "confirm", status: "waiting", attempt: 1 }],
      })
      await store.completeWaitingStep(run.id, "confirm", {
        kind: "failure",
        error: { message: "nope" },
        permanent: true,
      })

      const step = (await store.loadRun(run.id, { steps: true }))!.steps![0]
      expect(step.status).toEqual("failed")
      expect(step.error).toEqual({ message: "nope" })
      expect(step.pendingFailure).toEqual({ permanent: true })
    })

    it("completes the parent's waiting step and resumes it in a child's commit", async () => {
      const parent = await t.created(newRun({ workflowId: "parent" }))
      await store.commit(parent.lease!, {
        steps: [
          { stepId: "spawn", status: "waiting", attempt: 1 },
          { stepId: "other", status: "running", attempt: 1 },
        ],
        releaseLease: true,
      })
      const completeParent = (stepId: string) => ({
        runId: parent.run.id,
        stepId,
        outcome: output(7),
      })

      const lost = await t.created()
      await store.acquireLease(lost.run.id, "other", 60_000, { force: true })
      await expect(
        store.commit(lost.lease!, {
          status: "succeeded",
          finished: true,
          completeParent: completeParent("spawn"),
        })
      ).rejects.toThrow(LeaseLostError)
      expect(await claimAll(store, "parent")).toEqual([])

      const notWaiting = await t.created()
      expect(
        (
          await store.commit(notWaiting.lease!, {
            status: "succeeded",
            finished: true,
            completeParent: completeParent("other"),
          })
        ).parentCompletion
      ).toEqual(expect.objectContaining({ ok: false }))

      const earlierAttempt = await t.created()
      expect(
        (
          await store.commit(earlierAttempt.lease!, {
            status: "succeeded",
            finished: true,
            delete: true,
            completeParent: { ...completeParent("spawn"), attempt: 2 },
          })
        ).parentCompletion
      ).toEqual(expect.objectContaining({ ok: false }))
      expect(await claimAll(store, "parent")).toEqual([])

      const child = await t.created()
      const result = await store.commit(child.lease!, {
        status: "succeeded",
        finished: true,
        delete: true,
        completeParent: { ...completeParent("spawn"), attempt: 1 },
      })
      expect(result.parentCompletion).toEqual(
        expect.objectContaining({ ok: true, status: "succeeded" })
      )
      const steps = (await store.loadRun(parent.run.id, { steps: true }))!
        .steps!
      expect(steps.find((s) => s.stepId === "spawn")).toEqual(
        expect.objectContaining({ status: "succeeded", output: 7 })
      )
      expect(steps.find((s) => s.stepId === "other")!.status).toEqual("running")
      const [timer] = await claimAll(store, "parent")
      expect(timer).toEqual(
        expect.objectContaining({
          kind: "resume",
          runId: parent.run.id,
          generation: result.parentCompletion!.timerGeneration,
        })
      )
    })

    it("keeps a child's link to its parent step apart from its metadata", async () => {
      const parent = await t.created()
      const { run } = await t.created(
        newRun({
          parentRunId: parent.run.id,
          parentStepId: "a",
          rootRunId: parent.run.id,
          parentStepAttempt: 3,
          completesParentStep: true,
          metadata: { user: "value" },
        })
      )
      for (const loaded of [
        run,
        await store.loadRun(run.id),
        (await store.queryRuns({ parentRunId: parent.run.id }))[0][0],
      ]) {
        expect(loaded).toEqual(
          expect.objectContaining({
            rootRunId: parent.run.id,
            parentStepAttempt: 3,
            completesParentStep: true,
            metadata: { user: "value" },
          })
        )
      }
      expect(await store.loadRun(parent.run.id)).toEqual(
        expect.objectContaining({
          rootRunId: null,
          parentStepAttempt: null,
          completesParentStep: false,
        })
      )
    })

    it("lets the child of an earlier attempt complete a later one that started no child", async () => {
      const parent = await t.created()
      await store.commit(parent.lease!, {
        steps: [
          { stepId: "adopted", status: "waiting", attempt: 2 },
          { stepId: "replaced", status: "waiting", attempt: 2 },
        ],
        releaseLease: true,
      })
      const child = (stepId: string, attempt: number) =>
        t.created(
          newRun({
            parentRunId: parent.run.id,
            parentStepId: stepId,
            completesParentStep: true,
            parentStepAttempt: attempt,
          })
        )
      const finish = async (
        lease: Lease,
        stepId: string,
        attempt: number,
        value: number
      ) =>
        (
          await store.commit(lease, {
            status: "succeeded",
            finished: true,
            completeParent: {
              runId: parent.run.id,
              stepId,
              attempt,
              outcome: output(value),
            },
          })
        ).parentCompletion

      const adopted = await child("adopted", 1)
      expect(await finish(adopted.lease!, "adopted", 1, 1)).toEqual(
        expect.objectContaining({ ok: true })
      )

      const stale = await child("replaced", 1)
      const current = await child("replaced", 2)
      expect(await finish(stale.lease!, "replaced", 1, 1)).toEqual(
        expect.objectContaining({ ok: false })
      )
      expect(await finish(current.lease!, "replaced", 2, 2)).toEqual(
        expect.objectContaining({ ok: true })
      )

      const steps = (await store.loadRun(parent.run.id, { steps: true }))!
        .steps!
      expect(steps.find((s) => s.stepId === "adopted")!.output).toEqual(1)
      expect(steps.find((s) => s.stepId === "replaced")!.output).toEqual(2)
    })

    it("clears the owner of a waiting step only for its attempt", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "waiting", attempt: 2, owner: "w" }],
      })
      const owner = async () =>
        (await store.loadRun(run.id, { steps: true }))!.steps![0].owner ?? null

      await store.clearStepOwner(run.id, "a", 1)
      expect(await owner()).toEqual("w")
      await store.clearStepOwner(run.id, "a", 2)
      expect(await owner()).toBeNull()
    })

    it("does not write back an owner that was cleared, but sets the owner of a new attempt", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [
          { stepId: "cleared", status: "waiting", attempt: 1, owner: "a" },
          { stepId: "next", status: "waiting", attempt: 1, owner: "a" },
        ],
      })
      await store.clearStepOwner(run.id, "cleared", 1)
      await store.clearStepOwner(run.id, "next", 1)

      await store.commit(lease!, {
        steps: [
          { stepId: "cleared", status: "compensating", attempt: 1, owner: "a" },
          { stepId: "next", status: "waiting", attempt: 2, owner: "b" },
        ],
      })

      const owners = Object.fromEntries(
        (await store.loadRun(run.id, { steps: true }))!.steps!.map((s) => [
          s.stepId,
          s.owner ?? null,
        ])
      )
      expect(owners).toEqual({ cleared: null, next: "b" })
    })

    it("moves a retry_scheduled step back to pending once", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "retry_scheduled", attempt: 1 }],
      })
      expect(await store.requestStepRetry(run.id, "a")).toEqual({
        ok: true,
        status: "pending",
      })
      expect((await store.requestStepRetry(run.id, "a")).ok).toBe(false)
    })

    it("deletes the given timers with a retry, and only with one", async () => {
      const { run, lease } = await t.created()
      const retry = resumeTimer(run, {
        id: `retry:${run.id}:a`,
        kind: "retry",
        stepId: "a",
      })
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "running", attempt: 2 }],
        timers: [retry],
      })
      expect(
        await store.requestStepRetry(run.id, "a", undefined, {
          deleteTimers: [retry.id],
        })
      ).toEqual({ ok: false, status: "running" })

      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "retry_scheduled", attempt: 2 }],
      })
      expect(
        (
          await store.requestStepRetry(run.id, "a", undefined, {
            deleteTimers: [retry.id],
          })
        ).ok
      ).toBe(true)
      expect(await claimAll(store, run.workflowId)).toEqual([])
    })

    it("touches the run when a step is completed or retried from outside", async () => {
      const first = await t.created()
      await store.commit(first.lease!, {
        steps: [
          { stepId: "a", status: "waiting", attempt: 1 },
          { stepId: "b", status: "retry_scheduled", attempt: 1 },
        ],
      })
      await t.advance(20)
      const second = await t.created()
      await t.advance(20)

      const order = async () =>
        (await store.queryRuns({}, { orderBy: "updated_at" }))[0].map(
          (r) => r.id
        )

      expect(await order()).toEqual([second.run.id, first.run.id])
      await store.completeWaitingStep(first.run.id, "a", output(1))
      expect(await order()).toEqual([first.run.id, second.run.id])

      await t.advance(20)
      await store.commit(second.lease!, { status: "waiting" })
      expect(await order()).toEqual([second.run.id, first.run.id])
      await t.advance(20)
      await store.requestStepRetry(first.run.id, "b")
      expect(await order()).toEqual([first.run.id, second.run.id])
    })

    it("moves failed compensations of a failed run back to compensating", async () => {
      const { run, lease } = await t.created()
      const timer = resumeTimer(run, { delayMs: 0 })
      expect(await store.requestCompensationRetry(run.id, timer)).toBe(false)

      await store.commit(lease!, {
        status: "failed",
        finished: true,
        flags: { compensationAttempts: { a: 3 } },
        steps: [
          { stepId: "a", status: "compensation_failed", attempt: 1 },
          { stepId: "b", status: "compensated", attempt: 1 },
        ],
        releaseLease: true,
      })
      expect(await store.requestCompensationRetry(run.id, timer)).toBe(true)

      const retried = (await store.loadRun(run.id, { steps: true }))!
      expect(retried.status).toEqual("compensating")
      expect(retried.finishedAt ?? null).toBeNull()
      expect(retried.flags.compensationAttempts).toBeUndefined()
      expect(
        Object.fromEntries(retried.steps!.map((s) => [s.stepId, s.status]))
      ).toEqual({ a: "compensating", b: "compensated" })
      const timers = await claimAll(store, run.workflowId)
      expect(timers.map((t) => t.runId)).toEqual([run.id])
      expect(await store.requestCompensationRetry(run.id, timer)).toBe(false)
    })
  })
}
