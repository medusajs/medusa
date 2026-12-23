import { Store } from "../../../store/store"
import { Conformance, LEASE, newRun, uid } from "./helpers"

export function schedulesConformance(t: Conformance) {
  describe("schedules", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const ID = "schedule"
    const spec = (overrides = {}) => ({
      workflowId: ID,
      intervalMs: 1000,
      concurrency: "forbid" as const,
      numberOfExecutions: 3,
      definitionHash: "hash",
      ...overrides,
    })
    const at = async (offsetMs: number) => new Date((await t.now()) + offsetMs)
    const claim = (owner = "a", ids = [ID]) =>
      store.claimDueSchedules(owner, 10, ids, 30_000)
    const fire = (
      owner: string,
      nextFireAt: Date | null,
      transactionId = uid("trx"),
      forbidIfActive = false
    ) =>
      store.triggerSchedule({
        workflowId: ID,
        owner,
        nextFireAt,
        fire: {
          run: newRun({ workflowId: ID, transactionId }),
          lease: LEASE,
          forbidIfActive,
        },
      })

    it("reports when the next schedule of the given workflows fires", async () => {
      const due = (ids: string[]) =>
        store.nextWorkDueAt!({
          known: [],
          loadable: [],
          mismatchGraceMs: 0,
          scheduledWorkflowIds: ids,
        })
      await store.upsertSchedule(spec(), await at(5_000))

      const now = await t.now()
      expect((await due([ID]))!.getTime() - now).toBeCloseTo(5_000, -2)
      expect(await due(["other"])).toBeNull()
    })

    it("lists every schedule by workflow id", async () => {
      const next = await at(5_000)
      await store.upsertSchedule(spec({ workflowId: "b" }), next)
      await store.upsertSchedule(
        spec({
          workflowId: "a",
          intervalMs: null,
          cron: "0 * * * *",
          numberOfExecutions: null,
        }),
        null
      )

      expect(await store.listSchedules()).toEqual([
        expect.objectContaining({
          workflowId: "a",
          cron: "0 * * * *",
          intervalMs: null,
          remaining: null,
          nextFireAt: null,
          lastTransactionId: null,
        }),
        expect.objectContaining({
          workflowId: "b",
          cron: null,
          intervalMs: 1000,
          remaining: 3,
          nextFireAt: next,
        }),
      ])
    })

    it("keeps the next fire across re-registration of the same spec", async () => {
      const first = await at(-1000)
      await store.upsertSchedule(spec(), first)
      await store.upsertSchedule(spec(), await at(60_000))
      const [claimed] = await claim()
      expect(claimed.schedule.nextFireAt!.getTime()).toEqual(first.getTime())
      expect(claimed.schedule.remaining).toEqual(3)
      await fire("a", first)

      await store.upsertSchedule(spec({ intervalMs: 2000 }), null)
      expect(await claim()).toEqual([])
    })

    it("hands a due schedule to one owner and advances it", async () => {
      await store.upsertSchedule(
        spec({ numberOfExecutions: 1 }),
        await at(-1000)
      )

      const [a, b] = await Promise.all([claim("a"), claim("b")])
      expect(a.length + b.length).toEqual(1)
      const owner = a.length ? "a" : "b"

      expect(await fire(owner === "a" ? "b" : "a", null)).toEqual({
        kind: "lost",
      })
      expect((await fire(owner, await at(-1000))).kind).toEqual("created")

      // No executions left.
      expect(await claim()).toEqual([])
    })

    it("starts over when the spec changes", async () => {
      const first = await at(-1000)
      await store.upsertSchedule(spec(), first)
      const [claimed] = await claim()
      expect(claimed.schedule.remaining).toEqual(3)
      await fire("a", first)

      await store.upsertSchedule(spec(), await at(60_000))
      const [kept] = await claim()
      expect(kept.schedule.remaining).toEqual(2)
      await fire("a", first, "trx")

      const next = await at(-500)
      await store.upsertSchedule(spec({ numberOfExecutions: 5 }), next)
      const [reset] = await claim()
      expect(reset.schedule.remaining).toEqual(5)
      expect(reset.schedule.nextFireAt!.getTime()).toEqual(next.getTime())
      expect(reset.schedule.lastTransactionId).toEqual("trx")
    })

    it("atomically advances a schedule and creates its run, skipping when forbidIfActive sees an active run", async () => {
      const nextDue = await at(-500)
      await store.upsertSchedule(
        spec({ numberOfExecutions: 2 }),
        await at(-1000)
      )

      expect(await claim()).toHaveLength(1)
      const created = await fire("a", nextDue, `${ID}:1`, true)
      if (created.kind !== "created") {
        throw new Error(`Expected a new run, got ${created.kind}`)
      }
      expect(created.run.transactionId).toEqual(`${ID}:1`)
      expect(created.lease).not.toBeNull()

      // A fire while the first run is active is skipped and uses no execution.
      const [second] = await claim()
      expect(second.schedule.remaining).toEqual(1)
      expect(await fire("a", nextDue, `${ID}:2`, true)).toEqual({
        kind: "skipped",
        reason: "active",
      })

      await store.commit(created.lease!, {
        status: "succeeded",
        finished: true,
        releaseLease: true,
      })
      const [third] = await claim()
      expect(third.schedule.remaining).toEqual(1)
      expect((await fire("a", await at(-100), `${ID}:3`, true)).kind).toEqual(
        "created"
      )
      expect(await claim()).toEqual([])
    })

    it("keeps schedules that are touched and removes the others once stale", async () => {
      const other = "other-schedule"
      const due = await at(-1000)
      await store.upsertSchedule(spec(), due)
      await store.upsertSchedule(spec({ workflowId: other }), due)
      await t.advance(20)
      const cutoff = await store.now()
      await t.advance(20)
      await store.touchSchedules([ID])

      expect(await store.deleteStaleSchedules(cutoff)).toEqual(1)
      const claimed = await claim("a", [ID, other])
      expect(claimed.map((c) => c.schedule.workflowId)).toEqual([ID])

      expect(await store.deleteStaleSchedules(await at(1000))).toEqual(1)
    })
  })
}
