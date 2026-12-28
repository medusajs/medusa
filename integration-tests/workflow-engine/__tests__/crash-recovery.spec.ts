import { WF } from "../fixtures/names"
import { entriesOf, isWorker, nodesOf, orderOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { holds } from "../harness/wait"

/**
 * Processes dying at every point of a run: mid-handler, between a handler and
 * its commit, right after a commit, during compensation, inside a child run.
 * Runs must resume from their last checkpoint on another node.
 */
describe("crash recovery", () => {
  const cluster = useCluster({
    label: "crash",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
    ],
  })

  it("resumes a run on a worker from its last checkpoint after its server dies mid-step", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    await c.node("server-1").kill()

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-a")).toEqual(["server-1"])
    const b = entriesOf(journal, "linear-b")
    expect(b[0].node).toBe("server-1")
    expect(b.slice(1).map((e) => isWorker(e.node))).toEqual([true])
    expect(nodesOf(journal, "linear-c").every(isWorker)).toBe(true)
    await c.assertInvariants()
  })

  it("runs a step again when its node died after the handler returned but before the commit", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").addFault({
      method: "commit",
      action: "exit-before",
      match: { transactionId: tx, stepId: "linear-b", stepStatus: "succeeded" },
    })
    await c.node("server-1").start(WF.linear, tx)

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-a")).toEqual(["server-1"])
    expect(nodesOf(journal, "linear-b", "invoke_done")).toHaveLength(2)
    expect(nodesOf(journal, "linear-b", "invoke_done")[0]).toBe("server-1")
    await c.assertInvariants()
  })

  it("does not run a step again when its node died right after the commit", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").addFault({
      method: "commit",
      action: "exit-after",
      match: { transactionId: tx, stepId: "linear-b", stepStatus: "succeeded" },
    })
    await c.node("server-1").start(WF.linear, tx)

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-b")).toEqual(["server-1"])
    expect(nodesOf(journal, "linear-c").every(isWorker)).toBe(true)
    await c.assertInvariants()
  })

  it("continues correctly when a commit was written but its reply was lost", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").addFault({
      method: "commit",
      action: "throw-after",
      match: { transactionId: tx, stepId: "linear-b", stepStatus: "succeeded" },
    })
    await c.node("server-1").run(WF.linear, tx)

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-b", "invoke_done")).toEqual(["server-1"])
    expect(nodesOf(journal, "linear-d", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("survives a commit that failed without being written", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").addFault({
      method: "commit",
      action: "throw",
      match: { transactionId: tx, stepId: "linear-c", stepStatus: "succeeded" },
    })
    const result = await c.node("server-1").run(WF.linear, tx)

    expect(result.errors).toEqual([])
    await c.waitForRun(tx, "succeeded")
    await c.assertInvariants()
  })

  it("continues compensation on a worker when the node compensating dies", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: {
        "linear-d": { permanent: true },
        "linear-b": { compensate: { gate: "never", node: "server-1" } },
      },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    await c.node("server-1").kill()

    await c.waitForRun(tx, "compensated")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-c", "compensate")).toEqual(["server-1"])
    expect(nodesOf(journal, "linear-b", "compensate_done").every(isWorker)).toBe(
      true
    )
    expect(orderOf(journal, "compensate_done", ["linear-a", "linear-b", "linear-c"])).toEqual(
      ["linear-c", "linear-b", "linear-a"]
    )
    await c.assertInvariants()
  })

  it("runs a background step again on another worker when its worker dies", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.background, tx, {
      script: { "background-work": { gate: "never", attempt: 1 } },
    })
    const [reached] = await c.waitForJournal({
      transactionId: tx,
      step: "background-work",
      phase: "reached",
    })
    await c.node(reached.node).kill()

    await c.waitForRun(tx, "succeeded")
    const work = entriesOf(await c.journal(tx), "background-work", "invoke_done")
    expect(work).toHaveLength(1)
    expect(work[0].node).not.toBe(reached.node)
    expect(work[0].attempt).toBeGreaterThan(1)
    await c.assertInvariants()
  })

  it("runs a background step whose start was written but whose commit reply was lost", async () => {
    const c = cluster()
    const tx = c.tx()
    // Whichever node parks the step loses the reply; it stays alive, so no
    // dead-instance recovery covers the step.
    await Promise.all(
      c.liveNodes.map((name) =>
        c.node(name).addFault({
          method: "commit",
          action: "throw-after",
          match: { transactionId: tx, stepId: "background-work", stepStatus: "waiting" },
        })
      )
    )
    await c.node("server-1").start(WF.background, tx)

    await c.waitForRun(tx, "succeeded")
    expect(entriesOf(await c.journal(tx), "background-work", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("resumes a parent and its nested children after the node running them dies inside a grandchild", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.nested, tx, {
      script: { "grandchild-g1": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ phase: "reached", step: "grandchild-g1" })
    await c.node("server-1").kill()

    await c.waitForRun(tx, "succeeded", 40_000)
    const runs = await c.runTree(tx)
    expect(runs.map((run) => run.status)).toEqual([
      "succeeded",
      "succeeded",
      "succeeded",
    ])
    const journal = await c.journal()
    expect(nodesOf(journal, "nested-a")).toEqual(["server-1"])
    expect(nodesOf(journal, "child-x")).toEqual(["server-1"])
    expect(nodesOf(journal, "nested-b", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("fails an interrupted summary run without compensating it", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.summary, tx, {
      script: { "summary-b": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "summary-b", phase: "reached" })
    await c.node("server-1").kill()

    const run = await c.waitForRun(tx, ["failed", "succeeded", "compensated"])
    expect(run.status).toBe("failed")
    expect(JSON.stringify(run.errors)).toMatch(/interrupt/i)
    const journal = await c.journal(tx)
    expect(journal.filter((e) => e.phase === "compensate")).toEqual([])
    expect(nodesOf(journal, "summary-c")).toEqual([])
    await c.assertInvariants()
  })

  it("does not let a node restarted under the same instance id keep the leases of its previous life", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { gate: "never", node: "server-1", attempt: 1 } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    await c.node("server-1").kill()
    await c.restart("server-1")

    await c.waitForRun(tx, "succeeded")
    expect(entriesOf(await c.journal(tx), "linear-b", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("waits while every node is down and resumes when one comes back", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-c": { gate: "never", attempt: 1 } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-c", phase: "reached" })
    await Promise.all(
      ["server-1", "worker-1", "worker-2"].map((name) => c.node(name).kill())
    )

    await holds(
      "the run to stay unfinished with nobody alive",
      async () => (await c.runOf(tx))?.status,
      (status) => status === "running",
      { forMs: 1_500 }
    )
    await c.restart("worker-2")

    await c.waitForRun(tx, "succeeded")
    expect(nodesOf(await c.journal(tx), "linear-d")).toEqual(["worker-2"])
    await c.assertInvariants()
  })

  it("recovers many runs at once when a server with many in flight dies", async () => {
    const c = cluster()
    const txs = Array.from({ length: 20 }, () => c.tx())
    await Promise.all(
      txs.map((tx) =>
        c.node("server-1").start(WF.fanout, tx, {
          script: { "fanout-p3": { gate: "never", node: "server-1" } },
        })
      )
    )
    await c.waitForJournal({ step: "fanout-p3", phase: "reached" }, txs.length)
    await c.node("server-1").kill()

    await Promise.all(txs.map((tx) => c.waitForRun(tx, "succeeded", 60_000)))
    const journal = await c.journal()
    const roots = journal.filter(
      (e) => e.step === "fanout-root" && e.phase === "invoke_done"
    )
    expect(roots).toHaveLength(txs.length)
    await c.assertInvariants({ settleMs: 60_000 })
  })
})
