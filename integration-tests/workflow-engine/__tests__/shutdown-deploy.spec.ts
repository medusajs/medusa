import { WF } from "../fixtures/names"
import { entriesOf, isWorker, nodesOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { holds } from "../harness/wait"

/**
 * Graceful shutdowns and deploys: instances stopping with work in flight,
 * restarting with a changed workflow, or never having a workflow at all.
 *
 * Leases last 10s here, so a run that moves within a few seconds of a
 * shutdown was handed over, not taken after its lease expired.
 */
describe("graceful shutdown and deploys", () => {
  const cluster = useCluster({
    label: "deploy",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
    ],
    timings: { heartbeatIntervalMs: 1_000, leaseTtlMs: 10_000, reaperIntervalMs: 500 },
  })

  it("lets a running step finish within the grace", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { sleepMs: 800, node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "invoke" })
    expect(await c.node("server-1").terminate()).toBe(0)

    await c.waitForRun(tx, "succeeded", 8_000)
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-b")).toEqual(["server-1"])
    expect(nodesOf(journal, "linear-b", "invoke_done")).toEqual(["server-1"])
    await c.assertInvariants()
  })

  it("hands a run over right after the grace when its step outlasts it", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    const stoppedAt = Date.now()
    await c.node("server-1").terminate()

    const [resumed] = await c.waitForJournal(
      { transactionId: tx, step: "linear-b", phase: "invoke_done" },
      1,
      8_000
    )
    expect(isWorker(resumed.node)).toBe(true)
    expect(resumed.at.getTime() - stoppedAt).toBeLessThan(
      c.timings.shutdownGraceMs + 4_000
    )
    await c.waitForRun(tx, "succeeded")
    await c.assertInvariants()
  })

  it("exits within the grace when a step of a run it resumed never returns", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-c": { gate: "never", attempt: [1, 2] } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-c", phase: "reached" })
    // worker-1 resumes the run from the timer server-1 leaves on shutdown.
    await c.node("worker-2").kill()
    await c.node("server-1").terminate()
    await c.waitForJournal({
      transactionId: tx,
      step: "linear-c",
      phase: "reached",
      node: "worker-1",
    })
    await c.restart("worker-2")

    const stoppedAt = Date.now()
    await c.node("worker-1").terminate(c.timings.shutdownGraceMs + 5_000)
    expect(Date.now() - stoppedAt).toBeLessThan(c.timings.shutdownGraceMs + 5_000)
    await c.waitForRun(tx, "succeeded", 15_000)
    await c.assertInvariants()
  })

  it("finishes a background step on a worker that shuts down within the grace", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.background, tx, {
      script: { "background-work": { sleepMs: 700 } },
    })
    const [started] = await c.waitForJournal({
      transactionId: tx,
      step: "background-work",
      phase: "invoke",
    })
    await c.node(started.node).terminate()

    await c.waitForRun(tx, "succeeded", 15_000)
    expect(entriesOf(await c.journal(tx), "background-work", "invoke_done")).toHaveLength(1)
    await c.assertInvariants()
  })

  it("keeps runs of the old definition on old instances during a rolling deploy", async () => {
    const c = cluster()
    const txs = Array.from({ length: 4 }, () => c.tx())
    // Every run blocks in linear-c, on whichever instance holds it, until the
    // deploy is done.
    await Promise.all(
      txs.map((tx) =>
        c.node("server-1").start(WF.linear, tx, {
          script: { "linear-c": { gate: "deploy" } },
        })
      )
    )
    await c.waitForJournal({ step: "linear-c", phase: "reached" }, txs.length)

    // Roll the server and one worker to the new definition; worker-2 stays on
    // the old one. Each shutdown hands its runs over after the grace.
    await c.node("server-1").terminate()
    await c.restart("server-1", { fixtures: "v2" })
    await c.node("worker-1").terminate()
    await c.restart("worker-1", { fixtures: "v2" })
    await c.openGate("deploy")

    await Promise.all(txs.map((tx) => c.waitForRun(tx, "succeeded", 40_000)))
    const journal = (await c.journal()).filter((e) =>
      txs.includes(e.transactionId!)
    )
    expect(nodesOf(journal, "linear-d")).toEqual(txs.map(() => "worker-2"))
    expect(nodesOf(journal, "linear-e")).toEqual([])

    // New runs use the new definition, on the new instances.
    const fresh = c.tx()
    await c.node("server-1").run(WF.linear, fresh)
    await c.waitForRun(fresh, "succeeded")
    expect(nodesOf(await c.journal(fresh), "linear-e")).toEqual(["server-1"])
    await c.assertInvariants()
  })

  it("leaves runs to instances that have their workflow", async () => {
    const c = cluster()
    await c.node("worker-1").terminate()
    await c.restart("worker-1", { fixtures: "without-linear" })

    // server-1 hands the run over on shutdown; only worker-2 can take it.
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    await c.node("server-1").terminate()
    await c.waitForRun(tx, "succeeded", 15_000)
    expect(nodesOf(await c.journal(tx), "linear-b")).toEqual([
      "server-1",
      "worker-2",
    ])

    // With only an instance lacking the workflow left, the run waits for one
    // that has it.
    await c.restart("server-1")
    await c.node("worker-2").terminate()
    const waiting = c.tx()
    await c.node("server-1").start(WF.linear, waiting, {
      script: { "linear-b": { gate: "never", node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: waiting, step: "linear-b", phase: "reached" })
    await c.node("server-1").terminate()
    await holds(
      "the run to wait for an instance with its workflow",
      async () => nodesOf(await c.journal(waiting), "linear-b"),
      (nodes) => nodes.length === 1,
      { forMs: c.timings.shutdownGraceMs + 2_000 }
    )
    await c.restart("worker-2")
    await c.waitForRun(waiting, "succeeded", 20_000)
    expect(nodesOf(await c.journal(waiting), "linear-b")).toEqual([
      "server-1",
      "worker-2",
    ])
    await c.assertInvariants()
  })
})
