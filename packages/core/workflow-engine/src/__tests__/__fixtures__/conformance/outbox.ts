import { OutboxRetryPolicy, OutboxRow, Store } from "../../../store/store"
import { Conformance, uid } from "./helpers"

const CLAIM_MS = 30_000

export function outboxConformance(t: Conformance) {
  describe("outbox", () => {
    let store: Store

    beforeEach(() => {
      store = t.store
    })

    const rows = (groupId: string, runId = uid("run")) => {
      return (
        suffix: string,
        overrides: Partial<OutboxRow> = {}
      ): OutboxRow => ({
        id: `${groupId}-${suffix}`,
        groupId,
        runId,
        stepId: "s",
        attempt: 1,
        messages: [{ name: suffix }],
        ...overrides,
      })
    }
    const group = "group"
    const row = rows(group)

    it("claims ready messages once, oldest first", async () => {
      await store.stageOutbox([row("c"), row("a"), row("b")])
      expect(await store.claimOutbox("a", 10, CLAIM_MS, group)).toEqual([])

      await store.markOutboxReady(group)
      expect(await store.claimOutbox("a", 2, CLAIM_MS, group)).toEqual([
        row("a"),
        row("b"),
      ])
      const rest = await store.claimOutbox("b", 10, CLAIM_MS, group)
      expect(rest.map((r) => r.id)).toEqual([row("c").id])
      expect(await store.claimOutbox("c", 10, CLAIM_MS, group)).toEqual([])
    })

    it("lets a claim expire and only deletes rows the owner still claims", async () => {
      await store.stageOutbox([row("a")])
      await store.markOutboxReady(group)

      expect(await store.claimOutbox("a", 10, 1, group)).toHaveLength(1)
      await t.advance(20)
      expect(await store.claimOutbox("b", 10, 1, group)).toHaveLength(1)

      await store.deleteOutboxIds([row("a").id], "a")
      await t.advance(20)
      expect(await store.claimOutbox("c", 10, CLAIM_MS, group)).toHaveLength(1)
      await store.deleteOutboxIds([row("a").id], "c")
      await t.advance(20)
      expect(await store.claimOutbox("d", 10, 1, group)).toEqual([])
    })

    it("defers messages that failed to publish", async () => {
      await store.stageOutbox([row("a"), row("b")])
      await store.markOutboxReady(group)

      await store.claimOutbox("a", 10, 1, group)
      await store.deferOutbox([row("a").id], "a", 60_000)
      await store.deferOutbox([row("b").id], "other", 60_000)
      await t.advance(20)

      const claimed = await store.claimOutbox("b", 10, CLAIM_MS, group)
      expect(claimed.map((r) => r.id)).toEqual([row("b").id])
    })

    it("backs off messages that failed to publish, by attempt", async () => {
      await store.stageOutbox([row("a"), row("b")])
      await store.markOutboxReady(group)
      const policy: OutboxRetryPolicy = {
        baseDelayMs: 60_000,
        maxDelayMs: 60_000,
        maxAttempts: 10,
      }

      expect(await store.claimOutbox("a", 1, 1, group)).toEqual([row("a")])
      expect(
        await store.failOutbox(
          [
            { id: row("a").id, error: { message: "boom" } },
            { id: row("b").id, error: { message: "not mine" } },
          ],
          "a",
          policy
        )
      ).toEqual([])
      await t.advance(20)

      // The failure keeps `a` claimed past its 1ms claim, for the backoff.
      // Failures of rows the owner does not claim are ignored.
      const claimed = await store.claimOutbox("b", 10, CLAIM_MS, group)
      expect(claimed.map((r) => r.id)).toEqual([row("b").id])
      expect(
        await store.failOutbox(
          [{ id: row("b").id, error: { message: "stolen" } }],
          "a",
          policy
        )
      ).toEqual([])
      expect(await store.claimOutbox("c", 10, CLAIM_MS, group)).toEqual([])
    })

    it("makes a message dead after the last attempt and never claims it again", async () => {
      await store.stageOutbox([row("a")])
      await store.markOutboxReady(group)
      const policy: OutboxRetryPolicy = {
        baseDelayMs: 1,
        maxDelayMs: 1,
        maxAttempts: 2,
      }
      const fail = (message: string) =>
        store.failOutbox([{ id: row("a").id, error: { message } }], "a", policy)

      expect(await store.claimOutbox("a", 10, CLAIM_MS, group)).toHaveLength(1)
      expect(await fail("first")).toEqual([])
      await t.advance(20)

      expect(await store.claimOutbox("a", 10, CLAIM_MS, group)).toHaveLength(1)
      expect(await fail("second")).toEqual([
        { ...row("a"), attempts: 2, lastError: { message: "second" } },
      ])
      await t.advance(20)

      expect(await store.claimOutbox("a", 10, CLAIM_MS, group)).toEqual([])
      await store.markOutboxReady(group)
      expect(await store.claimOutbox("a", 10, CLAIM_MS, group)).toEqual([])
      expect(await fail("again")).toEqual([])

      const sweep = (deadOutboxRetentionMs: number) =>
        store.deleteOrphans({
          limit: 1000,
          outboxStaleMs: 24 * 60 * 60_000,
          deadOutboxRetentionMs,
        })
      expect(await sweep(60_000)).toEqual(0)
      expect(await sweep(0)).toEqual(1)
    })

    it("deletes messages by name from inside a row, keeping the rest in order", async () => {
      const mixed = row("mixed", {
        messages: [
          { name: "keep", z: 1, a: 2 },
          { name: "drop" },
          { name: "keep-too" },
        ],
      })
      const onlyDropped = row("only-dropped", { messages: [{ name: "drop" }] })
      await store.stageOutbox([mixed, onlyDropped])

      await store.deleteOutbox({ groupId: group, names: ["drop"] })

      await store.markOutboxReady(group)
      const claimed = await store.claimOutbox("a", 10, CLAIM_MS, group)
      expect(claimed.map((r) => r.id)).toEqual([mixed.id])
      expect(claimed[0].messages).toEqual([
        { name: "keep", z: 1, a: 2 },
        { name: "keep-too" },
      ])
      expect(Object.keys(claimed[0].messages[0] as object)).toEqual([
        "name",
        "z",
        "a",
      ])
    })

    it("deletes messages by filter", async () => {
      const mine = rows(group, "run")
      await store.stageOutbox([
        mine("a-keep"),
        mine("b-attempt", { attempt: 2 }),
        mine("c-step", { stepId: "t" }),
        row("d-name"),
        row("e-keep"),
      ])

      await store.deleteOutbox({ runId: "run", stepId: "s", attempt: 2 })
      await store.deleteOutbox({ runId: "run", stepId: "t" })
      await store.deleteOutbox({ groupId: group, names: ["d-name"] })
      await store.deleteOutbox({})

      await store.markOutboxReady(group)
      const claimed = await store.claimOutbox("a", 10, CLAIM_MS, group)
      expect(claimed.map((r) => r.id)).toEqual([
        mine("a-keep").id,
        row("e-keep").id,
      ])
    })

    it("readies or discards groups with a run's final commit", async () => {
      const kept = await t.created()
      await store.stageOutbox([
        rows("ready", kept.run.id)("a"),
        rows("discarded", kept.run.id)("a"),
      ])
      await store.commit(kept.lease!, {
        status: "succeeded",
        finished: true,
        outbox: { readyGroup: "ready", discardGroup: "discarded" },
      })

      const deleted = await t.created()
      await store.stageOutbox([rows("deleted-ready", deleted.run.id)("a")])
      await store.commit(deleted.lease!, {
        status: "succeeded",
        delete: true,
        outbox: { readyGroup: "deleted-ready" },
      })

      expect(await store.claimOutbox("a", 10, CLAIM_MS, "ready")).toHaveLength(
        1
      )
      expect(
        await store.claimOutbox("a", 10, CLAIM_MS, "deleted-ready")
      ).toHaveLength(1)
      await store.markOutboxReady("discarded")
      expect(await store.claimOutbox("a", 10, CLAIM_MS, "discarded")).toEqual(
        []
      )
    })

    it("writes messages with a commit and claims a published group in the final one", async () => {
      const { run, lease } = await t.created()
      const mine = rows(group, run.id)

      await store.commit(lease!, { outbox: { stage: [mine("b")] } })
      expect(await store.claimOutbox("x", 10, CLAIM_MS, group)).toEqual([])
      await store.stageOutbox([row("a")])

      const result = await store.commit(lease!, {
        status: "succeeded",
        finished: true,
        outbox: {
          stage: [mine("c"), rows("discarded", run.id)("a")],
          readyGroup: group,
          discardGroup: "discarded",
          claim: { owner: "me", claimMs: CLAIM_MS },
        },
      })

      expect(result.claimedOutbox).toEqual([row("a"), mine("b"), mine("c")])
      expect(await store.claimOutbox("x", 10, CLAIM_MS, group)).toEqual([])
      await store.markOutboxReady("discarded")
      expect(await store.claimOutbox("x", 10, CLAIM_MS, "discarded")).toEqual(
        []
      )

      await store.deleteOutboxIds(
        result.claimedOutbox!.map((row) => row.id),
        "me"
      )
      await t.advance(20)
      expect(await store.claimOutbox("x", 10, 1, group)).toEqual([])
    })

    it("drops the run's messages of a step or attempt with a commit", async () => {
      const { run, lease } = await t.created()
      const mine = rows(group, run.id)
      await store.stageOutbox([
        row("other"),
        mine("x1", { stepId: "x", attempt: 1 }),
        mine("x2", { stepId: "x", attempt: 2 }),
        mine("y1", { stepId: "y", attempt: 1 }),
      ])

      await store.commit(lease!, {
        outbox: {
          stage: [
            mine("x1-late", { stepId: "x", attempt: 1 }),
            mine("z1", { stepId: "z", attempt: 1 }),
          ],
          drop: [{ stepId: "x", attempt: 1 }],
        },
      })
      const result = await store.commit(lease!, {
        status: "succeeded",
        finished: true,
        outbox: {
          drop: [{ stepId: "y" }],
          readyGroup: group,
          claim: { owner: "me", claimMs: CLAIM_MS },
        },
      })

      expect(result.claimedOutbox).toEqual([
        row("other"),
        mine("x2", { stepId: "x", attempt: 2 }),
        mine("z1", { stepId: "z", attempt: 1 }),
      ])
    })

    it("drops all of the run's messages when no step is named", async () => {
      const { run, lease } = await t.created()
      const mine = rows(group, run.id)
      await store.stageOutbox([row("other"), mine("a")])

      await store.commit(lease!, {
        status: "failed",
        delete: true,
        outbox: { stage: [mine("b")], drop: [{}] },
      })

      await store.markOutboxReady(group)
      expect(await store.claimOutbox("x", 10, CLAIM_MS, group)).toEqual([
        row("other"),
      ])
    })

    it("claims a published group with the commit that deletes its run", async () => {
      const { run, lease } = await t.created()
      const result = await store.commit(lease!, {
        status: "succeeded",
        delete: true,
        outbox: {
          stage: [rows(group, run.id)("a")],
          readyGroup: group,
          claim: { owner: "me", claimMs: CLAIM_MS },
        },
      })
      expect(result.claimedOutbox).toEqual([rows(group, run.id)("a")])
    })

    it("writes nothing for a commit whose lease was lost", async () => {
      const { run, lease } = await t.created()
      await store.acquireLease(run.id, "thief", 60_000, { force: true })
      await expect(
        store.commit(lease!, {
          outbox: { stage: [rows(group, run.id)("a")], readyGroup: group },
        })
      ).rejects.toThrow()
      await store.markOutboxReady(group)
      expect(await store.claimOutbox("x", 10, CLAIM_MS, group)).toEqual([])
    })

    it("sweeps stale staged messages of groups without a stored run", async () => {
      const { run } = await t.created()
      await store.stageOutbox([
        rows("orphaned")("a"),
        rows("alive", run.id)("a"),
        rows("alive")("b"),
        rows("published")("a"),
      ])
      await store.markOutboxReady("published")
      await t.advance(20)

      expect(await store.deleteOrphans({ limit: 1000, outboxStaleMs: 0 })).toBe(
        1
      )

      for (const id of ["orphaned", "alive"]) {
        await store.markOutboxReady(id)
      }
      expect(await store.claimOutbox("a", 10, CLAIM_MS, "orphaned")).toEqual([])
      expect(await store.claimOutbox("a", 10, CLAIM_MS, "alive")).toHaveLength(
        2
      )
      expect(
        await store.claimOutbox("a", 10, CLAIM_MS, "published")
      ).toHaveLength(1)
    })
  })
}
