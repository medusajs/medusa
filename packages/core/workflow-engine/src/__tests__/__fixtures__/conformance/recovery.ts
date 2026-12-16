import { StepStatus } from "../../../definition/types"
import { Store } from "../../../store/store"
import {
  claimAll,
  Conformance,
  LIVE_MS,
  newRun,
  resumeTimer,
  UNIQUE,
} from "./helpers"

export function recoveryConformance(t: Conformance) {
  describe("recovery and workers", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const leased = (owner: string, ttlMs: number) =>
      store.createRun(newRun(), UNIQUE, { owner, ttlMs })
    const stepStates = async (runId: string) =>
      Object.fromEntries(
        (await store.loadRun(runId, { steps: true }))!.steps!.map((s) => [
          s.stepId,
          [s.status, s.owner ?? null],
        ])
      )

    it("schedules a resume once for runs whose lease expired", async () => {
      const expired = await leased("dead", 1)
      const held = await leased("alive", 60_000)
      await t.advance(20)

      expect(await store.scheduleExpiredLeaseResumes(1000)).toEqual([
        expired.run.id,
      ])
      expect(await store.scheduleExpiredLeaseResumes(1000)).toEqual([])
      expect((await claimAll(store, "conformance")).map((t) => t.id)).toEqual([
        `resume:${expired.run.id}`,
      ])

      expect(await store.releaseLeasesOf("alive")).toEqual([held.run.id])
      expect(await store.scheduleExpiredLeaseResumes(1000)).toEqual([
        held.run.id,
      ])
    })

    it("asks running runs whose lease expired to cancel, when told to", async () => {
      const expired = await leased("dead", 1)
      const released = await leased("gone", 60_000)
      await store.releaseLeasesOf("gone")
      const held = await leased("alive", 60_000)
      await t.advance(20)

      expect(
        (await store.scheduleExpiredLeaseResumes(1000, { cancel: true })).sort()
      ).toEqual([expired.run.id, released.run.id].sort())

      const cancelRequested = async (runId: string) =>
        !!(await store.loadRun(runId))!.cancelRequestedAt
      expect(await cancelRequested(expired.run.id)).toBe(true)
      expect(await cancelRequested(released.run.id)).toBe(false)
      expect(await cancelRequested(held.run.id)).toBe(false)
      expect(
        (await claimAll(store, "conformance")).map((t) => t.id).sort()
      ).toEqual(
        [`resume:${expired.run.id}`, `resume:${released.run.id}`].sort()
      )
    })

    it("schedules the longest expired leases first and skips runs with a resume timer", async () => {
      const first = await leased("dead", 1)
      await t.advance(10)
      const second = await leased("dead", 1)
      const resuming = await leased("dead", 1)
      await store.scheduleTimers([resumeTimer(resuming.run, { delayMs: 0 })])
      await t.advance(20)

      expect(await store.scheduleExpiredLeaseResumes(1)).toEqual([first.run.id])
      expect(await store.scheduleExpiredLeaseResumes(10)).toEqual([
        second.run.id,
      ])
    })

    it("gives concurrent reapers different expired runs", async () => {
      const runs = await Promise.all(
        Array.from({ length: 20 }, () => leased("dead", 1))
      )
      await t.advance(20)

      const batches = await Promise.all(
        Array.from({ length: 4 }, () => store.scheduleExpiredLeaseResumes(5))
      )
      // Rows another reaper holds are skipped, not waited for, so a later
      // call picks up the rest.
      const claimed = batches.flat()
      const rest = await store.scheduleExpiredLeaseResumes(1000)
      expect([...claimed, ...rest].sort()).toEqual(
        runs.map((r) => r.run.id).sort()
      )
    })

    it("renews only the leases listed in heartbeat and lets unrenewed ones expire", async () => {
      const renewed = await leased("owner", 1)
      const unrenewed = await leased("owner", 1)
      await store.heartbeat(
        { id: "owner", mode: "worker" },
        { liveMs: LIVE_MS, renewRunIds: [renewed.run.id], leaseTtlMs: LIVE_MS }
      )
      await t.advance(20)

      // The owner still heartbeats, but the run it did not renew expired.
      expect(await store.scheduleExpiredLeaseResumes(1000)).toEqual([
        unrenewed.run.id,
      ])
      expect(
        (await store.acquireLease(renewed.run.id, "other", LIVE_MS)).ok
      ).toBe(false)
      expect(
        (await store.acquireLease(unrenewed.run.id, "other", LIVE_MS)).ok
      ).toBe(true)
    })

    it("releases every lease of an owner and no other", async () => {
      const mine = await Promise.all([
        leased("owner", 60_000),
        leased("owner", 60_000),
      ])
      const other = await leased("other", 60_000)

      expect((await store.releaseLeasesOf("owner")).sort()).toEqual(
        mine.map((r) => r.run.id).sort()
      )
      expect((await store.acquireLease(other.run.id, "x", 1000)).ok).toEqual(
        false
      )
      expect(await store.releaseLeasesOf("owner")).toEqual([])
    })

    it("resumes waiting runs that nothing will continue, a page at a time", async () => {
      const make = async (
        steps: Array<{ stepId: string; status: StepStatus }>,
        options: { lease?: boolean; timer?: "resume" | "retry" } = {}
      ) => {
        const { run, lease } = await t.created()
        await store.commit(lease!, {
          status: "waiting",
          steps: steps.map((step) => ({ ...step, attempt: 1 })),
          releaseLease: !options.lease,
          timers: options.timer
            ? [
                resumeTimer(run, {
                  id: `${options.timer}:${run.id}`,
                  kind: options.timer,
                  delayMs: 60_000,
                }),
              ]
            : [],
        })
        return run.id
      }
      const nothingLeft = await make([{ stepId: "a", status: "succeeded" }])
      const interrupted = await make([
        { stepId: "a", status: "running" },
        { stepId: "b", status: "waiting" },
      ])
      await make([{ stepId: "a", status: "waiting" }])
      await make([{ stepId: "a", status: "retry_scheduled" }])
      await make([{ stepId: "a", status: "succeeded" }], { lease: true })
      await make([{ stepId: "a", status: "pending" }], { timer: "retry" })
      await make([{ stepId: "a", status: "pending" }], { timer: "resume" })

      const found: string[] = []
      let after: string | null = null
      let pages = 0
      do {
        const page = await store.scheduleStrandedResumes(after, 2)
        found.push(...page.runIds)
        after = page.last
        pages++
      } while (after && pages < 10)
      expect(after).toBeNull()
      expect(pages).toBeGreaterThan(1)

      const stranded = [nothingLeft, interrupted].sort()
      expect(found.sort()).toEqual(stranded)
      expect(
        (await claimAll(store, "conformance")).map((t) => t.runId).sort()
      ).toEqual(stranded)
      expect((await store.scheduleStrandedResumes(null, 100)).runIds).toEqual(
        []
      )
    })

    it("names the live worker with the lowest id as the reaper", async () => {
      await store.heartbeat(
        { id: "a-server", mode: "server" },
        { liveMs: LIVE_MS }
      )
      expect(
        await store.heartbeat(
          { id: "b-worker", mode: "worker" },
          { liveMs: LIVE_MS }
        )
      ).toEqual({ reaper: "b-worker" })
      expect(
        await store.heartbeat(
          { id: "a-server", mode: "server" },
          { liveMs: LIVE_MS }
        )
      ).toEqual({ reaper: "b-worker" })
      expect(
        await store.heartbeat(
          { id: "a-worker", mode: "worker" },
          { liveMs: LIVE_MS }
        )
      ).toEqual({ reaper: "a-worker" })
      await store.removeWorker("a-worker")
      expect(
        await store.heartbeat(
          { id: "b-worker", mode: "worker" },
          { liveMs: LIVE_MS }
        )
      ).toEqual({ reaper: "b-worker" })
    })

    it("moves background steps of dead instances to running", async () => {
      const { run, lease } = await t.created()
      await store.heartbeat({ id: "live", mode: "worker" }, { liveMs: LIVE_MS })
      await store.commit(lease!, {
        steps: [
          { stepId: "dead", status: "waiting", attempt: 1, owner: "gone" },
          { stepId: "live", status: "waiting", attempt: 1, owner: "live" },
          { stepId: "cleared", status: "waiting", attempt: 1, owner: "gone" },
        ],
      })
      await store.clearStepOwner(run.id, "cleared", 1)

      expect(
        await store.recoverOrphanedSteps(new Date((await t.now()) - 60_000))
      ).toEqual([run.id])
      expect(await claimAll(store, run.workflowId)).toEqual([
        expect.objectContaining({ kind: "resume", runId: run.id }),
      ])
      expect(await stepStates(run.id)).toEqual({
        dead: ["running", null],
        live: ["waiting", "live"],
        cleared: ["waiting", null],
      })
    })

    it("frees a compensating step from its handler's owner, without running it again", async () => {
      const { run, lease } = await t.created()
      for (const id of ["owner", "live"]) {
        await store.heartbeat({ id, mode: "worker" }, { liveMs: LIVE_MS })
      }
      await store.commit(lease!, {
        status: "compensating",
        steps: [
          { stepId: "dead", status: "compensating", attempt: 1, owner: "gone" },
          { stepId: "live", status: "compensating", attempt: 1, owner: "live" },
          {
            stepId: "returned",
            status: "compensating",
            attempt: 1,
            owner: "owner",
          },
          {
            stepId: "unstarted",
            status: "compensating",
            attempt: 1,
            owner: "owner",
          },
        ],
      })
      await store.clearStepOwner(run.id, "returned", 1)

      expect(
        await store.recoverOrphanedSteps(new Date((await t.now()) - 60_000))
      ).toEqual([run.id])
      expect(await store.recoverUnstartedSteps("owner", [], 0)).toEqual([
        run.id,
      ])
      expect(await claimAll(store, run.workflowId)).toEqual([
        expect.objectContaining({ kind: "resume", runId: run.id }),
      ])
      expect(await stepStates(run.id)).toEqual({
        dead: ["compensating", null],
        live: ["compensating", "live"],
        returned: ["compensating", null],
        unstarted: ["compensating", null],
      })
    })

    it("moves waiting steps an owner holds but does not run to running", async () => {
      const { run, lease } = await t.created()
      await store.commit(lease!, {
        steps: [
          { stepId: "lost", status: "waiting", attempt: 1, owner: "owner" },
          { stepId: "running", status: "waiting", attempt: 2, owner: "owner" },
          { stepId: "stale", status: "waiting", attempt: 1, owner: "owner" },
          { stepId: "other", status: "waiting", attempt: 1, owner: "other" },
        ],
      })
      const running = [
        { runId: run.id, stepId: "running", attempt: 2 },
        // An earlier attempt does not keep the step.
        { runId: run.id, stepId: "stale", attempt: 3 },
      ]

      // Steps written within minAgeMs may be starting.
      expect(
        await store.recoverUnstartedSteps("owner", running, 60_000)
      ).toEqual([])
      expect(await store.recoverUnstartedSteps("owner", running, 0)).toEqual([
        run.id,
      ])
      expect(await claimAll(store, run.workflowId)).toEqual([
        expect.objectContaining({ kind: "resume", runId: run.id }),
      ])
      expect(await stepStates(run.id)).toEqual({
        lost: ["running", null],
        running: ["waiting", "owner"],
        stale: ["running", null],
        other: ["waiting", "other"],
      })
    })

    it("refreshes every worker's heartbeat", async () => {
      const { lease } = await t.created()
      await store.heartbeat(
        { id: "worker", mode: "worker" },
        { liveMs: LIVE_MS }
      )
      await store.commit(lease!, {
        steps: [
          { stepId: "a", status: "waiting", attempt: 1, owner: "worker" },
        ],
      })
      await t.advance(40)
      const cutoff = new Date((await t.now()) - 20)

      await store.refreshWorkerHeartbeats()

      expect(await store.recoverOrphanedSteps(cutoff)).toEqual([])
      expect(await store.deleteStaleWorkers(cutoff)).toEqual(0)
    })

    it("deletes workers that stopped heartbeating", async () => {
      const { run, lease } = await t.created()
      await store.heartbeat(
        { id: "worker", mode: "worker" },
        { liveMs: LIVE_MS }
      )
      await store.commit(lease!, {
        steps: [
          { stepId: "a", status: "waiting", attempt: 1, owner: "worker" },
        ],
      })
      const longAgo = async () => new Date((await t.now()) - 60_000)

      expect(await store.deleteStaleWorkers(await longAgo())).toEqual(0)
      expect(await store.recoverOrphanedSteps(await longAgo())).toEqual([])

      expect(
        await store.deleteStaleWorkers(new Date((await t.now()) + 60_000))
      ).toEqual(1)
      expect(await store.recoverOrphanedSteps(await longAgo())).toEqual([
        run.id,
      ])
    })
  })
}
