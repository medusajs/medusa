import { WF } from "../fixtures/names"
import { entriesOf, nodesOf, orderOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { holds } from "../harness/wait"

/**
 * Failures inside workflows: permanent failures, timeouts, cancellation,
 * compensations that fail, and the options that let a run continue past a
 * failed step.
 */
describe("failures and compensation", () => {
  const cluster = useCluster({
    label: "compensation",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "server-2", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
    ],
  })

  it("compensates every completed step in reverse order after a failure deep in the graph", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.linear, tx, {
      script: { "linear-d": { permanent: true } },
    })

    const run = await c.waitForRun(tx, "compensated")
    expect(run.steps.map((s) => s.status)).toEqual([
      "compensated",
      "compensated",
      "compensated",
      "compensated",
    ])
    const journal = await c.journal(tx)
    expect(
      orderOf(journal, "compensate_done", ["linear-a", "linear-b", "linear-c"])
    ).toEqual(["linear-c", "linear-b", "linear-a"])
    expect(entriesOf(journal, "linear-d")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("retries a failing step up to its retries before compensating", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.linear, tx, {
      script: { "linear-c": { failAlways: true } },
    })

    await c.waitForRun(tx, "compensated")
    const journal = await c.journal(tx)
    expect(entriesOf(journal, "linear-c").map((e) => e.attempt)).toEqual([1, 2, 3])
    await c.assertInvariants()
  })

  it("compensates every branch of a fan-out, then the root", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.fanout, tx, {
      script: { "fanout-p3": { permanent: true } },
    })

    await c.waitForRun(tx, "compensated")
    const journal = await c.journal(tx)
    expect(entriesOf(journal, "fanout-join")).toEqual([])
    const rootCompensation = entriesOf(journal, "fanout-root", "compensate")[0]
    const branchCompensations = journal.filter(
      (e) => e.phase === "compensate_done" && e.step!.startsWith("fanout-p")
    )
    expect(rootCompensation).toBeDefined()
    expect(branchCompensations.every((e) => e.id < rootCompensation.id)).toBe(true)
    await c.assertInvariants()
  })

  it("retries a failing compensation and finishes compensating", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.linear, tx, {
      script: {
        "linear-d": { permanent: true },
        "linear-a": { compensate: { failTimes: 1 } },
      },
    })

    await c.waitForRun(tx, "compensated")
    expect(
      entriesOf(await c.journal(tx), "linear-a", "compensate").map((e) => e.attempt)
    ).toEqual([1, 2])
    await c.assertInvariants()
  })

  it("keeps a run whose compensation failed for good until an operator retries it", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.linear, tx, {
      script: {
        "linear-d": { permanent: true },
        // Fails wherever it first runs (the server); the operator's retry
        // lands on a worker, as after fixing the cause.
        "linear-b": { compensate: { failAlways: true, node: "server-1" } },
      },
    })

    const failed = await c.waitForRun(tx, ["failed", "compensated"])
    expect(failed.status).toBe("failed")
    expect(failed.steps.find((s) => s.stepId === "linear-b")?.status).toBe(
      "compensation_failed"
    )
    await holds(
      "the failed run to be kept",
      async () => (await c.runOf(tx))?.status,
      (status) => status === "failed",
      { forMs: 1_500 }
    )

    await c.node("server-2").retryCompensation(WF.linear, tx)
    await c.waitForRun(tx, "compensated")
    expect(
      nodesOf(await c.journal(tx), "linear-a", "compensate_done")
    ).toHaveLength(1)
    await c.assertInvariants()
  })

  it("cancels a waiting run, compensates what ran, and refuses a late completion", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")

    await c.node("server-2").cancel(WF.async, tx)
    const run = await c.waitForRun(tx, ["cancelled", "compensated"])
    expect(run.status).toBe("cancelled")

    await c
      .node("server-1")
      .setStepSuccess({ workflowId: WF.async, transactionId: tx, stepId: "async-confirm" })
      .catch(() => undefined)
    await holds(
      "the cancelled run to stay cancelled",
      async () => c.runOf(tx),
      (current) =>
        current?.status === "cancelled" &&
        !current.steps.some((s) => s.stepId === "async-after" && s.status !== "pending"),
      { forMs: 1_500 }
    )
    expect(nodesOf(await c.journal(tx), "async-after")).toEqual([])
    await c.assertInvariants()
  })

  it("compensates a nested failure from the grandchild up to the parent", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.nested, tx, {
      script: { "grandchild-g2": { permanent: true } },
    })

    await c.waitForRun(tx, "compensated")
    const journal = await c.journal()
    expect(entriesOf(journal, "nested-b")).toEqual([])
    const order = orderOf(journal, "compensate_done", [
      "grandchild-g1",
      "child-x",
      "nested-a",
    ])
    expect(order).toEqual(["grandchild-g1", "child-x", "nested-a"])
    await c.assertInvariants()
  })

  it("lets a run succeed past a step that may fail permanently", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.continueOnFailure, tx, {
      script: { "continue-flaky": { permanent: true } },
    })

    const run = await c.waitForRun(tx, "succeeded")
    expect(run.steps.find((s) => s.stepId === "continue-flaky")?.status).toBe(
      "failed"
    )
    expect(nodesOf(await c.journal(tx), "continue-c", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("skips the rest of a run after a step that may be skipped fails", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.skipOnFailure, tx, {
      script: { "skip-flaky": { permanent: true } },
    })

    const run = await c.waitForRun(tx, "succeeded")
    expect(run.steps.find((s) => s.stepId === "skip-c")?.status).toBe("skipped")
    expect(nodesOf(await c.journal(tx), "skip-c")).toEqual([])
    await c.assertInvariants()
  })

  it("times out a slow step and compensates the run", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.stepTimeout, tx, {
      script: { "step-timeout-slow": { sleepMs: 1_500 } },
    })

    const run = await c.waitForRun(tx, ["compensated", "failed"])
    expect(run.status).toBe("compensated")
    expect(nodesOf(await c.journal(tx), "step-timeout-after")).toEqual([])
    await c.assertInvariants()
  })

  it("times out a whole run that waits too long and compensates it", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.runTimeout, tx)

    const run = await c.waitForRun(tx, ["compensated", "failed", "cancelled"])
    expect(run.status).toBe("compensated")
    expect(nodesOf(await c.journal(tx), "run-timeout-a", "compensate_done")).toHaveLength(1)
    expect(nodesOf(await c.journal(tx), "run-timeout-c")).toEqual([])
    await c.assertInvariants()
  })

  it("ignores a completion for a step that already timed out", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.asyncTimeout, tx)
    await c.waitForRun(tx, "compensated")

    await c
      .node("server-2")
      .setStepSuccess({
        workflowId: WF.asyncTimeout,
        transactionId: tx,
        stepId: "async-timeout-confirm",
      })
      .catch(() => undefined)
    await holds(
      "the run to stay compensated",
      async () => (await c.runOf(tx))?.status,
      (status) => status === "compensated",
      { forMs: 1_000 }
    )
    await c.assertInvariants()
  })

  it("fails an async step from outside and compensates the run", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")
    await c.node("server-2").setStepFailure(
      { workflowId: WF.async, transactionId: tx, stepId: "async-confirm" },
      "declined by the provider"
    )

    await c.waitForRun(tx, "compensated")
    expect(nodesOf(await c.journal(tx), "async-before", "compensate_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("waits for a manual retry, then continues on a worker", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.manualRetry, tx, {
      script: { "manual-work": { failTimes: 1 } },
    })
    await c.waitForStep(tx, "manual-work", ["retry_scheduled", "waiting", "failed"])
    await holds(
      "the step to wait for a manual retry",
      async () => nodesOf(await c.journal(tx), "manual-work"),
      (nodes) => nodes.length === 1,
      { forMs: 1_000 }
    )

    await c.node("server-2").retryStep({
      workflowId: WF.manualRetry,
      transactionId: tx,
      stepId: "manual-work",
    })
    await c.waitForRun(tx, "succeeded")
    expect(entriesOf(await c.journal(tx), "manual-work").map((e) => e.attempt)).toEqual([
      1, 2,
    ])
    await c.assertInvariants()
  })
})
