import { LeaseLostError } from "../../../errors"
import { IdPolicy, Store } from "../../../store/store"
import {
  claimAll,
  Conformance,
  LEASE,
  newRun,
  resumeTimer,
  uid,
  UNIQUE,
} from "./helpers"

export function runsConformance(t: Conformance) {
  describe("runs, leases and commits", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    it("keeps values round trip", async () => {
      const { run } = await t.created()
      const loaded = await store.loadRun(run.id)
      expect(loaded!.input).toEqual({
        at: new Date("2026-01-01T00:00:00.000Z"),
        big: BigInt(10),
      })
      expect(loaded!.context).toEqual({ eventGroupId: "group" })
    })

    it("keeps the key order of stored values", async () => {
      const ordered = () => ({ zebra: 1, a: { long_key: 2, b: 3 }, mid: [4] })
      const keys = (value: unknown) => JSON.stringify(value)
      const { run, lease } = await t.created(
        newRun({ input: ordered(), context: ordered(), metadata: ordered() })
      )
      await store.commit(lease!, {
        memo: { m: ordered() },
        steps: [
          {
            stepId: "s",
            status: "succeeded",
            attempt: 1,
            output: ordered(),
            compensateInput: ordered(),
          },
        ],
      })
      await store.commit(lease!, {
        status: "succeeded",
        result: ordered(),
        finished: true,
      })
      await store.stageOutbox([
        {
          id: "msg",
          groupId: "group",
          runId: run.id,
          stepId: "s",
          attempt: 1,
          messages: [ordered()],
        },
      ])
      await store.markOutboxReady("group")

      const loaded = await store.loadRun(run.id, { steps: true })
      const [message] = await store.claimOutbox("x", 10, 1000, "group")
      const expected = keys(ordered())
      expect(keys(loaded!.input)).toBe(expected)
      expect(keys(loaded!.context)).toBe(expected)
      expect(keys(loaded!.metadata)).toBe(expected)
      expect(keys(loaded!.result)).toBe(expected)
      expect(keys(loaded!.memo!.m)).toBe(expected)
      expect(keys(loaded!.steps![0].output)).toBe(expected)
      expect(keys(loaded!.steps![0].compensateInput)).toBe(expected)
      expect(keys(message.messages[0])).toBe(expected)
    })

    it("keeps one active run per workflow and transaction id, whatever the policy", async () => {
      const NOT_UNIQUE: IdPolicy = { unique: false, idempotent: false }
      const first = await t.created()
      for (const policy of [UNIQUE, NOT_UNIQUE]) {
        const second = await store.createRun(
          newRun({ transactionId: first.run.transactionId }),
          policy,
          LEASE
        )
        expect(second.kind).toEqual("running")
        expect(second.run.id).toEqual(first.run.id)
      }

      await store.commit(first.lease!, { status: "succeeded", finished: true })
      const third = await store.createRun(
        newRun({ transactionId: first.run.transactionId }),
        NOT_UNIQUE,
        LEASE
      )
      expect(third.kind).toEqual("created")
    })

    it("lets exactly one of two concurrent starts win", async () => {
      const results = await Promise.all([
        store.createRun(newRun({ transactionId: "trx" }), UNIQUE, LEASE),
        store.createRun(newRun({ transactionId: "trx" }), UNIQUE, LEASE),
      ])
      expect(results.map((r) => r.kind).sort()).toEqual(["created", "running"])
    })

    it("skips the check for ids that are not unique", async () => {
      const first = await t.created()
      const second = await store.createRun(
        newRun({ transactionId: first.run.transactionId, workflowId: "other" }),
        { unique: false, idempotent: false },
        LEASE
      )
      expect(second.kind).toEqual("created")
    })

    it("returns a finished idempotent run and starts over otherwise", async () => {
      const { run, lease } = await t.created(newRun({ retentionMs: 60_000 }))
      await store.commit(lease!, {
        status: "succeeded",
        result: { ok: true },
        finished: true,
        steps: [
          {
            stepId: "a",
            status: "succeeded",
            attempt: 1,
            output: "a",
            compensateInput: "a",
          },
        ],
      })

      const idempotent = await store.createRun(
        newRun({ transactionId: run.transactionId }),
        { unique: true, idempotent: true },
        LEASE
      )
      expect(idempotent.kind).toEqual("finished")
      expect(idempotent.run.result).toEqual({ ok: true })
      expect(idempotent.run.steps).toHaveLength(1)

      const again = await store.createRun(
        newRun({ transactionId: run.transactionId }),
        UNIQUE,
        LEASE
      )
      expect(again.kind).toEqual("created")
    })

    it("ignores interrupted failed runs when checking idempotent", async () => {
      const { run, lease } = await t.created(newRun({ idempotent: true }))
      await store.commit(lease!, {
        status: "failed",
        flags: { interrupted: true },
        finished: true,
        releaseLease: true,
      })

      const retry = await store.createRun(
        newRun({ transactionId: run.transactionId, idempotent: true }),
        { unique: true, idempotent: true },
        LEASE
      )
      expect(retry.kind).toEqual("created")
    })

    it("fences writes on the lease token", async () => {
      const { run, lease } = await t.created()
      await expect(
        store.commit({ ...lease!, token: "stale" }, { status: "waiting" })
      ).rejects.toBeInstanceOf(LeaseLostError)

      expect(await store.acquireLease(run.id, "other", 1000)).toEqual({
        ok: false,
        reason: "held",
      })
      expect(await store.acquireLease("missing", "other", 1000)).toEqual({
        ok: false,
        reason: "missing",
      })
      await store.releaseLease(lease!)
      const acquired = await store.acquireLease(run.id, "other", 1000)
      expect(acquired.ok).toEqual(true)
      const next = acquired.ok ? acquired.lease : null

      await expect(
        store.commit(lease!, { status: "waiting" })
      ).rejects.toBeInstanceOf(LeaseLostError)
      await expect(store.commit(next!, { status: "waiting" })).resolves.toEqual(
        { cancelRequested: false }
      )

      expect((await store.acquireLease(run.id, "third", 1000)).ok).toBe(false)
      expect(
        (await store.acquireLease(run.id, "third", 1000, { force: true })).ok
      ).toBe(true)
      await expect(
        store.commit(next!, { status: "waiting" })
      ).rejects.toBeInstanceOf(LeaseLostError)
    })

    it("fences a commit of only steps on the lease token without touching the run", async () => {
      const { run, lease } = await t.created()
      const before = (await store.loadRun(run.id))!.updatedAt
      await t.advance(20)

      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "succeeded", attempt: 1, output: 1 }],
      })
      const after = await store.loadRun(run.id, { steps: true })
      expect(after!.steps).toEqual([
        expect.objectContaining({
          stepId: "a",
          status: "succeeded",
          output: 1,
        }),
      ])
      expect(new Date(after!.updatedAt).getTime()).toEqual(
        new Date(before).getTime()
      )

      await expect(
        store.commit(
          { ...lease!, token: "stale" },
          { steps: [{ stepId: "b", status: "succeeded", attempt: 1 }] }
        )
      ).rejects.toBeInstanceOf(LeaseLostError)
      await store.releaseLease(lease!)
      await expect(
        store.commit(lease!, {
          steps: [{ stepId: "b", status: "succeeded", attempt: 1 }],
        })
      ).rejects.toBeInstanceOf(LeaseLostError)
      expect(
        (await store.loadRun(run.id, { steps: true }))!.steps!.map(
          (step) => step.stepId
        )
      ).toEqual(["a"])
    })

    it("returns the run with its steps when it takes a lease to load it", async () => {
      const { run, lease } = await t.created()
      const startedAt = new Date("2026-03-04T05:06:07.089Z")
      await store.commit(lease!, {
        status: "waiting",
        steps: [
          {
            stepId: "a",
            status: "succeeded",
            attempt: 1,
            output: { at: startedAt },
            compensateInput: { id: 1 },
            startedAt,
            finishedAt: startedAt,
          },
          { stepId: "b", status: "waiting", attempt: 2, owner: "me" },
        ],
        releaseLease: true,
      })

      const acquired = await store.acquireLease(run.id, "other", 1000, {
        load: true,
      })
      expect(acquired.ok).toEqual(true)
      const loaded = acquired.ok ? acquired.run : undefined
      expect(loaded).toEqual(await store.loadRun(run.id, { steps: true }))
      expect(loaded!.status).toEqual("waiting")
      const steps = Object.fromEntries(
        loaded!.steps!.map((step) => [step.stepId, step])
      )
      expect(steps.a).toEqual(
        expect.objectContaining({
          output: { at: startedAt },
          compensateInput: { id: 1 },
          startedAt,
          finishedAt: startedAt,
        })
      )
      expect(steps.b).toEqual(
        expect.objectContaining({ status: "waiting", attempt: 2, owner: "me" })
      )
      expect(
        await store.acquireLease(run.id, "third", 1000, { load: true })
      ).toEqual({ ok: false, reason: "held" })
    })

    it("sets deadlines, due times and lease reads on its own clock", async () => {
      const before = await t.now()
      const { run } = await t.created(newRun({ timeoutMs: 60_000 }))
      const after = await t.now()
      const deadline = run.deadlineAt!.getTime() - 60_000
      expect(deadline).toBeGreaterThanOrEqual(before)
      expect(deadline).toBeLessThanOrEqual(after)
      expect((await t.created()).run.deadlineAt ?? null).toBeNull()

      await store.scheduleTimers([resumeTimer(run)])
      const [timer] = await claimAll(store, run.workflowId)
      expect(timer.dueAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
      expect(timer.dueAt.getTime()).toBeLessThanOrEqual((await t.now()) - 1000)

      const acquired = await store.acquireLease(run.id, "other", 1000, {
        force: true,
      })
      const now = await t.now()
      expect(acquired).toEqual(expect.objectContaining({ ok: true }))
      if (acquired.ok) {
        expect(acquired.now.getTime()).toBeGreaterThanOrEqual(after)
        expect(acquired.now.getTime()).toBeLessThanOrEqual(now)
      }
    })

    it("adds memo entries with a commit and keeps the earlier ones", async () => {
      const { run, lease } = await t.created()
      expect((await store.loadRun(run.id))?.memo ?? null).toBeNull()

      const at = new Date("2026-01-01T00:00:00.000Z")
      await store.commit(lease!, { memo: { a: 1, b: { at } } })
      await store.commit(lease!, { memo: { c: false } })
      await store.commit(lease!, { status: "waiting" })

      expect((await store.loadRun(run.id))?.memo).toEqual({
        a: 1,
        b: { at },
        c: false,
      })
    })

    it("replaces the flags with a commit", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        flags: { interruptions: { a: 1 }, timedOut: true },
      })
      await store.commit(lease!, { flags: { interruptions: { b: 2 } } })
      await store.commit(lease!, { status: "waiting" })

      expect((await store.loadRun(run.id))!.flags).toEqual({
        interruptions: { b: 2 },
      })
    })

    it("reports the cancel request as it stands after the commit", async () => {
      const kept = await t.created()
      await store.requestCancel(kept.run.id)
      await expect(store.commit(kept.lease!, {})).resolves.toEqual({
        cancelRequested: true,
      })

      const cleared = await t.created()
      await store.requestCancel(cleared.run.id)
      await expect(
        store.commit(cleared.lease!, { cancelRequestedAt: null })
      ).resolves.toEqual({ cancelRequested: false })

      const deleted = await t.created()
      await store.requestCancel(deleted.run.id)
      await expect(
        store.commit(deleted.lease!, { status: "cancelled", delete: true })
      ).resolves.toEqual({ cancelRequested: true })
    })

    it("touches the run with a cancel request, and only sets its time once", async () => {
      const { run } = await t.created()
      await t.advance(20)
      await store.requestCancel(run.id)
      const first = (await store.loadRun(run.id))!
      expect(first.updatedAt.getTime()).toBeGreaterThan(run.updatedAt.getTime())
      expect(first.cancelRequestedAt).toBeTruthy()

      await t.advance(20)
      await store.requestCancel(run.id)
      const second = (await store.loadRun(run.id))!
      expect(second.cancelRequestedAt!.getTime()).toEqual(
        first.cancelRequestedAt!.getTime()
      )
      await expect(store.requestCancel(uid("missing"))).resolves.toBeUndefined()
    })

    it("deletes a run and its steps in the final commit", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "succeeded", attempt: 1 }],
      })
      await store.commit(lease!, { status: "succeeded", delete: true })
      expect(await store.loadRun(run.id)).toBeNull()
    })
  })
}
