import { WF } from "../fixtures/names"
import { entriesOf, nodesOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { seeded } from "../harness/random"

/**
 * Workflows that combine every composition feature, and many runs at once
 * while nodes fail.
 */
describe("complex workflows and load", () => {
  const cluster = useCluster({
    label: "complex",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "server-2", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
      { name: "worker-3", mode: "worker" },
    ],
  })

  async function completeConfirm(tx: string, node = "server-2") {
    const c = cluster()
    await c.waitForStep(tx, "complex-confirm", "waiting", 30_000)
    await c.node(node).setStepSuccess({
      workflowId: WF.complex,
      transactionId: tx,
      stepId: "complex-confirm",
    })
  }

  it("runs parallel branches, a transform, a condition, a nested child, an async step and a hook across nodes", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.complex, tx, { flag: true })
    await completeConfirm(tx)

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal()
    for (const step of [
      "complex-start",
      "complex-left",
      "complex-right",
      "complex-conditional",
      "child-x",
      "grandchild-g1",
      "complex-finish",
    ]) {
      expect(nodesOf(journal.filter((e) => e.runId), step, "invoke_done").length).toBeGreaterThan(0)
    }
    expect(
      journal.some((e) => e.step === "complexFinished" && e.phase === "invoke_done")
    ).toBe(true)
    await c.assertInvariants()
  })

  it("skips the conditional branch when its condition is false", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.complex, tx, { flag: false })
    await completeConfirm(tx)

    const run = await c.waitForRun(tx, "succeeded")
    expect(nodesOf(await c.journal(tx), "complex-conditional")).toEqual([])
    expect(run.steps.find((s) => s.stepId === "complex-conditional")?.status).toBe(
      "skipped"
    )
    await c.assertInvariants()
  })

  it("succeeds through retries, a crash in a child and a lost commit in one run", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").addFault({
      method: "commit",
      action: "throw-after",
      match: { transactionId: tx, stepId: "complex-start", stepStatus: "succeeded" },
    })
    await c.node("server-1").run(WF.complex, tx, {
      flag: true,
      script: {
        "complex-left": { failTimes: 2 },
        "complex-right": { failTimes: 1 },
        "grandchild-g2": { exit: true, attempt: 1 },
      },
    })
    await completeConfirm(tx)

    await c.waitForRun(tx, "succeeded", 40_000)
    // The lost commit stored attempt 1 of complex-left as started, so it may
    // be run again as an interrupted attempt without running itself.
    const attempts = entriesOf(await c.journal(tx), "complex-left").map(
      (e) => e.attempt
    )
    expect(attempts.slice(-2)).toEqual([2, 3])
    expect(new Set(attempts).size).toEqual(attempts.length)
    await c.assertInvariants({ settleMs: 40_000 })
  })

  it("compensates the whole tree when the async step is declined", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.complex, tx, { flag: true })
    await c.waitForStep(tx, "complex-confirm", "waiting", 30_000)
    await c.node("server-2").setStepFailure(
      { workflowId: WF.complex, transactionId: tx, stepId: "complex-confirm" },
      "declined"
    )

    await c.waitForRun(tx, "compensated")
    const runs = await c.runTree(tx)
    expect(runs.every((run) => run.status === "compensated" || run.parentRunId)).toBe(true)
    expect(nodesOf(await c.journal(tx), "complex-start", "compensate_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("starts a transaction id once when two servers start it at the same time", async () => {
    const c = cluster()
    const tx = c.tx()
    // Once the first run finishes, the transaction id can be started again.
    const input = { script: { "linear-a": { sleepMs: 1_000 } } }
    const results = await Promise.allSettled([
      c.node("server-1").run(WF.linear, tx, input),
      c.node("server-2").run(WF.linear, tx, input),
    ])

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    await c.waitForRun(tx, "succeeded")
    expect(await c.runTree(tx)).toHaveLength(1)
    expect(nodesOf(await c.journal(tx), "linear-a")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("finishes 60 concurrent runs of mixed workflows while workers die", async () => {
    const c = cluster()
    const random = seeded(Number(process.env.E2E_SEED ?? 42))
    const shapes = [WF.linear, WF.fanout, WF.background, WF.nested, WF.events, WF.retry]
    const runs = Array.from({ length: 60 }, () => ({
      tx: c.tx("load"),
      workflowId: random.pick(shapes),
      server: random.pick(["server-1", "server-2"]),
      script: random.chance(0.3)
        ? { "retry-work": { failTimes: 2 }, "fanout-p2": { failTimes: 1 } }
        : undefined,
    }))

    const starts = Promise.all(
      runs.map((run) =>
        c.node(run.server).start(run.workflowId, run.tx, { script: run.script })
      )
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
    await c.node("worker-1").kill()
    await starts
    await new Promise((resolve) => setTimeout(resolve, 700))
    await c.node("worker-2").kill()

    await Promise.all(runs.map((run) => c.waitForRun(run.tx, "succeeded", 90_000)))
    await c.assertInvariants({ settleMs: 60_000 })
  })
})
