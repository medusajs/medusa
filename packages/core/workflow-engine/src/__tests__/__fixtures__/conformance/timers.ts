import { NewTimer, Store } from "../../../store/store"
import { CLAIM, Conformance, LIVE_MS, newRun, uid } from "./helpers"

export function timersConformance(t: Conformance) {
  describe("timers", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const KNOWN = [{ workflowId: "timers", hash: "hash" }]
    const timer = (overrides: Partial<NewTimer> = {}): NewTimer => ({
      id: uid("timer"),
      kind: "resume",
      runId: uid("run"),
      workflowId: "timers",
      definitionHash: "hash",
      delayMs: -1000,
      ...overrides,
    })
    const claim = (owner: string, overrides = {}) =>
      store.claimDueTimers(owner, 10, KNOWN, { ...CLAIM, ...overrides })

    it("claims due timers once and leaves future ones", async () => {
      const due = timer()
      await store.scheduleTimers([due, timer({ delayMs: 60_000 })])

      const [first, second] = await Promise.all([claim("a"), claim("b")])
      expect([...first, ...second].map((t) => t.id)).toEqual([due.id])
    })

    it("claims timers of another definition only once the grace has passed", async () => {
      const mismatched = timer({ definitionHash: "other" })
      await store.scheduleTimers([mismatched, timer({ workflowId: "unknown" })])
      expect(await claim("a")).toEqual([])

      await t.advance(20)
      const claimed = await claim("a", { mismatchGraceMs: 10 })
      expect(claimed.map((t) => t.id)).toEqual([mismatched.id])
    })

    it("claims timers of workflows the caller can load, whatever their definition", async () => {
      const lazy = timer({ workflowId: "lazy", definitionHash: "other" })
      await store.scheduleTimers([lazy])

      expect(await claim("a")).toEqual([])
      const claimed = await store.claimDueTimers("a", 10, [], {
        ...CLAIM,
        loadable: ["lazy"],
      })
      expect(claimed.map((t) => t.id)).toEqual([lazy.id])
    })

    const nextDue = (
      known = KNOWN,
      opts: { loadable?: string[]; mismatchGraceMs?: number } = {}
    ) =>
      store.nextWorkDueAt!({
        known,
        loadable: opts.loadable ?? [],
        mismatchGraceMs: opts.mismatchGraceMs ?? 60_000,
        scheduledWorkflowIds: [],
      })
    // Real time passes between the write and the read, so compare within 5s
    const inMs = async (at: Date | null) => at!.getTime() - (await t.now())

    it("reports when the next timer it could claim is due, a claimed one once its claim lapses", async () => {
      expect(await nextDue()).toBeNull()

      await store.scheduleTimers([
        timer({ delayMs: 120_000 }),
        timer({ delayMs: 60_000 }),
        timer({ workflowId: "other", delayMs: 10_000 }),
      ])
      expect(await inMs(await nextDue())).toBeCloseTo(60_000, -4)

      await store.scheduleTimers([timer()])
      await claim("a", { claimMs: 30_000 })
      expect(await inMs(await nextDue())).toBeCloseTo(30_000, -4)
      expect(await nextDue([])).toBeNull()
    })

    it("reports a timer of another definition once its grace passed, unless the workflow is loadable", async () => {
      await store.scheduleTimers([timer({ definitionHash: "other" })])

      expect(await inMs(await nextDue())).toBeCloseTo(60_000, -4)
      expect(
        await inMs(await nextDue([], { loadable: ["timers"] }))
      ).toBeLessThanOrEqual(0)
    })

    it("lets a claim expire so another owner can take the timer", async () => {
      await store.scheduleTimers([timer()])
      expect(await claim("a", { claimMs: 1 })).toHaveLength(1)
      await t.advance(20)
      expect(await claim("b")).toHaveLength(1)
    })

    it("lets another owner take a timer whose claimer stopped heartbeating", async () => {
      await store.heartbeat(
        { id: "claimer", mode: "worker" },
        { liveMs: LIVE_MS }
      )
      await store.scheduleTimers([timer()])
      expect(await claim("claimer")).toHaveLength(1)

      expect(await claim("b", { ownerTimeoutMs: 60_000 })).toEqual([])
      await t.advance(20)
      expect(await claim("b", { ownerTimeoutMs: 1 })).toHaveLength(1)
    })

    it("keeps the claim of an owner that never heartbeated", async () => {
      await store.scheduleTimers([timer()])
      expect(await claim("silent")).toHaveLength(1)
      await t.advance(20)
      expect(await claim("b", { ownerTimeoutMs: 1 })).toEqual([])
    })

    it("keeps a timer that was written again while it was handled", async () => {
      const due = timer()
      await store.scheduleTimers([due])
      const [claimed] = await claim("a")

      await store.scheduleTimers([due])
      expect(await store.completeTimer(due.id, claimed.generation!)).toBe(false)

      const [again] = await claim("b")
      expect(again.id).toEqual(due.id)
      expect(again.generation).toBeGreaterThan(claimed.generation!)
      expect(await store.completeTimer(due.id, again.generation!)).toBe(true)
      expect(await claim("c")).toEqual([])
    })

    it("keeps the earlier due time when a timer is written again", async () => {
      const early = timer({ delayMs: -5000 })
      await store.scheduleTimers([early])
      await store.scheduleTimers([{ ...early, delayMs: 60_000 }])
      const [claimed] = await claim("a")
      expect(claimed.id).toEqual(early.id)
    })

    it("gives a claimed timer the due time it is written with again", async () => {
      const due = timer()
      await store.scheduleTimers([due])
      const [claimed] = await claim("a")

      await store.scheduleTimers([{ ...due, delayMs: 60_000 }])
      expect(await store.completeTimer(due.id, claimed.generation!)).toBe(false)
      expect(await claim("b")).toEqual([])
    })

    it("only moves a timer that exists earlier when asked to", async () => {
      const due = timer()
      await store.scheduleTimers([due])
      const [claimed] = await claim("a")

      await store.scheduleTimers([{ ...due, delayMs: 0 }], {
        onlyEarlier: true,
      })
      expect(await store.completeTimer(due.id, claimed.generation!)).toBe(true)

      const later = timer({ delayMs: 60_000 })
      await store.scheduleTimers([later])
      await store.scheduleTimers([{ ...later, delayMs: -1000 }], {
        onlyEarlier: true,
      })
      const [moved] = await claim("a")
      expect(moved.id).toEqual(later.id)
    })

    it("defers a claimed timer", async () => {
      await store.scheduleTimers([timer()])
      const [claimed] = await claim("a")
      await store.deferTimer(claimed.id, claimed.generation!, 60_000)
      expect(await claim("b")).toEqual([])
      expect(await store.completeTimer(claimed.id, claimed.generation!)).toBe(
        true
      )
    })

    it("deletes a timer with a commit only while it has the given generation", async () => {
      const { run, lease } = await t.created(newRun({ workflowId: "timers" }))
      const resume = timer({ id: `resume:${run.id}`, runId: run.id })
      await store.scheduleTimers([resume])

      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "succeeded", attempt: 1 }],
        completeTimer: { id: resume.id, generation: 2 },
      })
      expect(await store.completeTimer(resume.id, 1)).toBe(true)

      await store.scheduleTimers([resume])
      await store.commit(lease!, {
        steps: [{ stepId: "b", status: "succeeded", attempt: 1 }],
        completeTimer: { id: resume.id, generation: 1 },
      })
      expect(await store.completeTimer(resume.id, 1)).toBe(false)
    })

    it("writes a timer together with a step completion", async () => {
      const { run, lease } = await t.created(newRun({ workflowId: "timers" }))
      await store.commit(lease!, {
        steps: [{ stepId: "a", status: "waiting", attempt: 1 }],
      })
      const output = { kind: "output" as const, output: 1, compensateInput: 1 }
      const result = await store.completeWaitingStep(
        run.id,
        "a",
        output,
        timer({ id: `resume:${run.id}`, runId: run.id })
      )
      expect(result.timerGeneration).toEqual(1)

      const failed = await store.completeWaitingStep(
        run.id,
        "a",
        output,
        timer({ id: `resume-2:${run.id}`, runId: run.id })
      )
      expect(failed.ok).toBe(false)
      expect((await claim("a")).map((t) => t.id)).toEqual([`resume:${run.id}`])
    })

    it("writes a timer together with a cancel request", async () => {
      const { run } = await t.created(newRun({ workflowId: "timers" }))
      await store.requestCancel(
        run.id,
        timer({ id: `resume:${run.id}`, runId: run.id })
      )
      expect((await store.loadRun(run.id))!.cancelRequestedAt).toBeTruthy()

      await store.requestCancel(uid("run"), timer())

      expect((await claim("a")).map((t) => t.id)).toEqual([`resume:${run.id}`])
    })

    it("deletes every timer of a run it deletes, and writes none", async () => {
      const { run, lease } = await t.created(newRun({ workflowId: "timers" }))
      await store.commit(lease!, { timers: [timer({ runId: run.id })] })
      await store.commit(lease!, {
        status: "succeeded",
        delete: true,
        timers: [timer({ runId: run.id })],
      })
      expect(await claim("a")).toEqual([])
    })

    it("deletes a run's timers in its final commit", async () => {
      const { run, lease } = await t.created(newRun({ workflowId: "timers" }))
      await store.commit(lease!, { timers: [timer({ runId: run.id })] })
      await store.commit(lease!, {
        status: "succeeded",
        finished: true,
        deleteRunTimers: true,
      })
      expect(await claim("a")).toEqual([])
    })
  })
}
