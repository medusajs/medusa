import { Page, Store } from "../../../store/store"
import { claimAll, Conformance, newRun, resumeTimer } from "./helpers"

export function queriesConformance(t: Conformance) {
  describe("queries and retention", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const finish = async (
      retentionMs: number | null,
      retainForMs?: number,
      workflowId = "conformance"
    ) => {
      const { run, lease } = await t.created(
        newRun({ workflowId, retentionMs })
      )
      await store.commit(lease!, {
        status: "succeeded",
        result: { ok: true },
        finished: true,
        releaseLease: true,
        ...(retainForMs === undefined ? {} : { retainForMs }),
        timers: [resumeTimer(run)],
      })
      return run
    }

    it("keeps an unretained finished run for retainForMs and deletes it once expired", async () => {
      const run = await finish(null, 5)
      const longer = await finish(null, 60_000)

      const kept = await store.loadRun(run.id)
      expect(kept?.status).toEqual("succeeded")
      expect(kept?.result).toEqual({ ok: true })

      await t.advance(20)
      expect(await store.deleteExpired()).toEqual(1)
      expect(await store.loadRun(run.id)).toBeNull()
      expect(await store.loadRun(longer.id)).not.toBeNull()
    })

    it("treats a retention of zero as none", async () => {
      const unretained = await finish(null, 0)
      const fallsBack = await finish(0, 5)
      await t.advance(20)

      expect(await store.deleteExpired()).toEqual(1)
      expect(await store.loadRun(fallsBack.id)).toBeNull()
      expect(await store.loadRun(unretained.id)).not.toBeNull()
    })

    it("deletes expired runs in batches with their timers, and nothing else", async () => {
      const expired = [
        await finish(1, undefined, "retention"),
        await finish(1, undefined, "retention"),
        await finish(1, undefined, "retention"),
      ]
      const kept = await finish(60_000, undefined, "retention")
      const active = await t.created(newRun({ retentionMs: 1 }))
      await t.advance(20)

      expect(await store.deleteExpired({ batchSize: 1, maxBatches: 2 })).toBe(2)
      expect(await store.deleteExpired({ batchSize: 1 })).toBe(1)
      for (const run of expired) {
        expect(await store.loadRun(run.id)).toBeNull()
      }
      expect(await store.loadRun(kept.id)).not.toBeNull()
      expect(await store.loadRun(active.run.id)).not.toBeNull()
      expect((await claimAll(store, "retention")).map((t) => t.runId)).toEqual([
        kept.id,
      ])
    })

    it("prefers the active run when finding by transaction id", async () => {
      const first = await t.created(newRun({ retentionMs: 60_000 }))
      await store.commit(first.lease!, { status: "failed", finished: true })
      const second = await t.created(
        newRun({ transactionId: first.run.transactionId })
      )
      const found = await store.findRun("conformance", first.run.transactionId)
      expect(found!.id).toEqual(second.run.id)
    })

    it("filters, pages and counts runs", async () => {
      for (let i = 0; i < 3; i++) {
        await t.created(newRun({ transactionId: `needle-${i}` }))
      }
      await t.created(newRun({ transactionId: "other" }))
      await t.created(
        newRun({ workflowId: "elsewhere", transactionId: "needle" })
      )

      const [page, count] = await store.queryRuns(
        { workflowId: "conformance", q: "NEEDLE" },
        { limit: 2, offset: 0 }
      )
      expect(count).toEqual(3)
      expect(page).toHaveLength(2)

      const [notRunning] = await store.queryRuns({ statusNot: ["running"] })
      expect(notRunning).toHaveLength(0)
    })

    it("searches for wildcard characters literally", async () => {
      for (const transactionId of ["a%b", "axb", "a_c", "abc", "a\\d", "ad"]) {
        await t.created(newRun({ transactionId }))
      }
      const search = async (q: string) =>
        (await store.queryRuns({ q }))[0].map((r) => r.transactionId)

      expect(await search("a%b")).toEqual(["a%b"])
      expect(await search("a_c")).toEqual(["a_c"])
      expect(await search("a\\d")).toEqual(["a\\d"])
    })

    it("orders runs by creation or last update", async () => {
      const first = await t.created()
      await t.advance(20)
      const second = await t.created()
      await t.advance(20)
      await store.commit(first.lease!, { context: { touched: true } })

      const ids = async (page: Page) =>
        (await store.queryRuns({}, page))[0].map((run) => run.id)

      expect(await ids({})).toEqual([second.run.id, first.run.id])
      expect(await ids({ orderBy: "created_at", order: "asc" })).toEqual([
        first.run.id,
        second.run.id,
      ])
      expect(await ids({ orderBy: "updated_at" })).toEqual([
        first.run.id,
        second.run.id,
      ])
      expect(await ids({ orderBy: "updated_at", order: "asc" })).toEqual([
        second.run.id,
        first.run.id,
      ])
    })
  })
}
