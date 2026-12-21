import { WF } from "../fixtures/names"
import { entriesOf, isServer, isWorker, nodesOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { waitFor } from "../harness/wait"

/**
 * Work moving from the servers that start runs to the workers that do
 * everything else, as in a Medusa deployment with `workerMode` set.
 */
const topology = [
  { name: "server-1", mode: "server" as const },
  { name: "server-2", mode: "server" as const },
  { name: "worker-1", mode: "worker" as const },
  { name: "worker-2", mode: "worker" as const },
]

describe("handover from servers to workers, with the Redis notifier", () => {
  // Polling every 10s: anything that happens faster was woken by the notifier.
  const cluster = useCluster({
    label: "handover",
    nodes: topology,
    timings: { pollIntervalMs: 10_000 },
  })

  it("runs sync steps on the server that started the run", async () => {
    const c = cluster()
    const tx = c.tx()
    const result = await c.node("server-1").run(WF.linear, tx)

    expect(result.errors).toEqual([])
    const journal = await c.journal(tx)
    for (const step of ["linear-a", "linear-b", "linear-c", "linear-d"]) {
      expect(nodesOf(journal, step)).toEqual(["server-1"])
    }
    await c.assertInvariants()
  })

  it("continues an async step completed on another server on a worker, within the notifier's latency", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")

    const completedAt = Date.now()
    await c.node("server-2").setStepSuccess({
      workflowId: WF.async,
      transactionId: tx,
      stepId: "async-confirm",
    })
    await c.waitForRun(tx, "succeeded")
    const [after] = await c.waitForJournal({
      transactionId: tx,
      step: "async-after",
      phase: "invoke_done",
    })

    expect(isWorker(after.node)).toBe(true)
    expect(after.at.getTime() - completedAt).toBeLessThan(5_000)
    expect(nodesOf(await c.journal(tx), "async-before")).toEqual(["server-1"])
    await c.assertInvariants()
  })

  it("hands retry delays to workers", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.retry, tx, {
      script: { "retry-work": { failTimes: 2 } },
    })
    await c.waitForRun(tx, "succeeded")

    const journal = await c.journal(tx)
    const attempts = entriesOf(journal, "retry-work")
    expect(attempts.map((e) => e.attempt)).toEqual([1, 2, 3])
    expect(attempts[0].node).toBe("server-1")
    expect(attempts.slice(1).every((e) => isWorker(e.node))).toBe(true)
    expect(nodesOf(journal, "retry-after").every(isWorker)).toBe(true)
    await c.assertInvariants()
  })

  it("runs background steps on workers, and continues the run there", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.background, tx, {
      script: { "background-work": { sleepMs: 300 } },
    })
    await c.waitForRun(tx, "succeeded")

    const journal = await c.journal(tx)
    expect(nodesOf(journal, "background-before")).toEqual(["server-1"])
    expect(nodesOf(journal, "background-work")).toHaveLength(1)
    expect(nodesOf(journal, "background-work").every(isWorker)).toBe(true)
    expect(nodesOf(journal, "background-after").every(isWorker)).toBe(true)
    await c.assertInvariants()
  })

  it("times out a waiting step on a worker and compensates the run there", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.asyncTimeout, tx)
    const run = await c.waitForRun(tx, ["compensated", "failed"])

    expect(run.status).toBe("compensated")
    expect(
      run.steps.find((s) => s.stepId === "async-timeout-confirm")?.status
    ).toBe("compensated")
    const journal = await c.journal(tx)
    const compensations = journal.filter((e) => e.phase === "compensate")
    expect(compensations.length).toBeGreaterThan(0)
    expect(compensations.every((e) => isWorker(e.node))).toBe(true)
    await c.assertInvariants()
  })

  it("tells a subscriber on the starting server when the run finishes on a worker", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").subscribe(WF.async, tx)
    await c.node("server-1").run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")
    await c.node("server-2").setStepSuccess({
      workflowId: WF.async,
      transactionId: tx,
      stepId: "async-confirm",
    })

    const seen = await waitFor(
      "server-1 to hear that the run finished",
      () => c.node("server-1").finishedSeen(tx),
      (value) => !!value,
      { timeoutMs: 5_000 }
    )
    expect(seen?.state).toBe("done")
    await c.assertInvariants()
  })

  it("never runs a worker's part of a run on a server", async () => {
    const c = cluster()
    const txs = Array.from({ length: 8 }, () => c.tx())
    await Promise.all(
      txs.map((tx, i) =>
        c.node(i % 2 ? "server-1" : "server-2").run(WF.background, tx, {
          script: { "background-work": { failTimes: 1 } },
        })
      )
    )
    await Promise.all(txs.map((tx) => c.waitForRun(tx, "succeeded")))

    const journal = await c.journal()
    const workerSteps = journal.filter(
      (e) =>
        txs.includes(e.transactionId!) &&
        (e.step === "background-work" || e.step === "background-after")
    )
    expect(workerSteps.filter((e) => isServer(e.node))).toEqual([])
    await c.assertInvariants()
  })
})

describe("handover without a notifier", () => {
  const cluster = useCluster({
    label: "handover_polling",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "worker-1", mode: "worker" },
    ],
    notifier: false,
  })

  it("finds handed-over work by polling", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")
    await c.node("server-1").setStepSuccess({
      workflowId: WF.async,
      transactionId: tx,
      stepId: "async-confirm",
    })
    await c.waitForRun(tx, "succeeded")

    expect(nodesOf(await c.journal(tx), "async-after")).toEqual(["worker-1"])
    await c.assertInvariants()
  })

  it("runs retries and background steps on the worker", async () => {
    const c = cluster()
    const retryTx = c.tx()
    const backgroundTx = c.tx()
    await c.node("server-1").run(WF.retry, retryTx, {
      script: { "retry-work": { failTimes: 1 } },
    })
    await c.node("server-1").run(WF.background, backgroundTx)
    await c.waitForRun(retryTx, "succeeded")
    await c.waitForRun(backgroundTx, "succeeded")

    expect(
      entriesOf(await c.journal(retryTx), "retry-work").map((e) => e.node)
    ).toEqual(["server-1", "worker-1"])
    expect(nodesOf(await c.journal(backgroundTx), "background-work")).toEqual([
      "worker-1",
    ])
    await c.assertInvariants()
  })
})
