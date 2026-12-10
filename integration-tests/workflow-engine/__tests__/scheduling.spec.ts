import { WF } from "../fixtures/names"
import { useCluster } from "../harness/cluster"
import { JournalEntry } from "../harness/journal"

/**
 * Scheduled workflows across several workers: each fire happens once, only
 * on instances that dispatch, without overlap when forbidden, and through a
 * worker dying.
 */
describe("scheduled workflows", () => {
  const cluster = useCluster({
    label: "scheduling",
    nodes: [
      { name: "server-1", mode: "server", fixtures: "scheduled" },
      { name: "worker-1", mode: "worker", fixtures: "scheduled" },
      { name: "worker-2", mode: "worker", fixtures: "scheduled" },
      { name: "worker-3", mode: "worker", fixtures: "scheduled" },
    ],
  })

  const ticks = async (step: string) =>
    (await cluster().journal()).filter((e) => e.step === step)

  const invokesByRun = (entries: JournalEntry[]) => {
    const counts = new Map<string, number>()
    for (const entry of entries.filter((e) => e.phase === "invoke")) {
      counts.set(entry.runId!, (counts.get(entry.runId!) ?? 0) + 1)
    }
    return counts
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  it("fires an interval schedule once per interval, only on workers", async () => {
    const before = (await ticks("scheduled-tick")).length
    const startedAt = Date.now()
    await sleep(6_000)
    const elapsed = (Date.now() - startedAt) / 1_000

    const entries = (await ticks("scheduled-tick")).slice(before)
    const fires = invokesByRun(entries)
    expect(fires.size).toBeGreaterThanOrEqual(Math.floor(elapsed) - 2)
    expect(fires.size).toBeLessThanOrEqual(Math.ceil(elapsed) + 1)
    expect([...fires.values()].every((count) => count === 1)).toBe(true)
    expect(entries.every((entry) => entry.node.startsWith("worker"))).toBe(true)
  })

  it("never overlaps fires of a schedule that forbids it", async () => {
    await sleep(6_000)
    const entries = await ticks("scheduled-slow-tick")
    const spans = [...invokesByRun(entries).keys()]
      .map((runId) => {
        const start = entries.find((e) => e.runId === runId && e.phase === "invoke")
        const end = entries.find((e) => e.runId === runId && e.phase === "invoke_done")
        return { start: start!.at.getTime(), end: end?.at.getTime() ?? Infinity }
      })
      .sort((a, b) => a.start - b.start)

    expect(spans.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i].start).toBeGreaterThanOrEqual(spans[i - 1].end)
    }
  })

  it("keeps firing once per interval while workers die and come back", async () => {
    const c = cluster()
    const before = (await ticks("scheduled-tick")).length
    const startedAt = Date.now()
    await sleep(1_500)
    await c.node("worker-1").kill()
    await sleep(2_000)
    await c.node("worker-2").kill()
    await sleep(2_000)
    await c.restart("worker-1")
    await sleep(2_000)
    const elapsed = (Date.now() - startedAt) / 1_000

    const entries = (await ticks("scheduled-tick")).slice(before)
    const fires = invokesByRun(entries)
    expect([...fires.values()].every((count) => count === 1)).toBe(true)
    // A dying worker can cost the fire it held, never more than one each.
    expect(fires.size).toBeGreaterThanOrEqual(Math.floor(elapsed) - 4)
    expect(fires.size).toBeLessThanOrEqual(Math.ceil(elapsed) + 1)
  })

  it("leaves the schedule's run records consistent", async () => {
    const c = cluster()
    const { rows } = await c.pool.query(
      `SELECT DISTINCT transaction_id FROM workflow_run
       WHERE workflow_id IN ($1, $2)`,
      [WF.scheduledInterval, WF.scheduledForbid]
    )
    await c.assertInvariants({
      transactionIds: rows.map((row) => row.transaction_id),
      unfinished: rows.map((row) => row.transaction_id),
    })
  })
})
