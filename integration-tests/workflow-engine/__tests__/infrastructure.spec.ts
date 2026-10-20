import { WF } from "../fixtures/names"
import { isWorker, nodesOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"

const topology = [
  { name: "server-1", mode: "server" as const },
  { name: "server-2", mode: "server" as const },
  { name: "worker-1", mode: "worker" as const },
  { name: "worker-2", mode: "worker" as const },
]

/**
 * Redis and Postgres misbehaving under live nodes.
 */
describe("infrastructure faults", () => {
  const cluster = useCluster({
    label: "infra",
    nodes: topology,
    timings: { pollIntervalMs: 1_000 },
  })

  async function asyncHandover(server: string, completer: string) {
    const c = cluster()
    const tx = c.tx()
    await c.node(server).run(WF.async, tx)
    await c.waitForStep(tx, "async-confirm", "waiting")
    await c.node(completer).setStepSuccess({
      workflowId: WF.async,
      transactionId: tx,
      stepId: "async-confirm",
    })
    await c.waitForRun(tx, "succeeded")
    expect(nodesOf(await c.journal(tx), "async-after").every(isWorker)).toBe(true)
    return tx
  }

  it("keeps working on polling when Redis is unreachable", async () => {
    const c = cluster()
    for (const node of topology) {
      c.cutRedis(node.name)
    }
    await asyncHandover("server-1", "server-2")

    const retryTx = c.tx()
    await c.node("server-2").run(WF.retry, retryTx, {
      script: { "retry-work": { failTimes: 1 } },
    })
    await c.waitForRun(retryTx, "succeeded")
    await c.assertInvariants()
  })

  it("uses the notifier again once Redis is back", async () => {
    const c = cluster()
    for (const node of topology) {
      c.cutRedis(node.name)
    }
    await asyncHandover("server-1", "server-2")
    for (const node of topology) {
      c.restoreRedis(node.name)
    }
    await asyncHandover("server-2", "server-1")
    await c.assertInvariants()
  })

  it("reconnects to Redis after its connections are reset", async () => {
    const c = cluster()
    for (const [name, proxy] of c.redisProxies) {
      proxy.resetConnections(name)
    }
    await asyncHandover("server-1", "server-1")
    await c.assertInvariants()
  })

  it("fails a start cleanly when the server cannot reach Postgres, and starts again once it can", async () => {
    const c = cluster()
    const failedTx = c.tx()
    c.cutPostgres("server-1")
    const failed = await c
      .node("server-1")
      .run(WF.linear, failedTx)
      .then(
        (result) => ({ result }),
        (error: Error) => ({ error })
      )
    expect(
      "error" in failed || (failed.result.errors ?? []).length > 0
    ).toBe(true)
    c.restorePostgres("server-1")

    const tx = c.tx()
    const result = await c.node("server-1").run(WF.linear, tx)
    expect(result.errors).toEqual([])
    // The failed start left either nothing or a run that is finished.
    const leftover = await c.runOf(failedTx)
    if (leftover) {
      await c.waitForRun(failedTx)
    }
    await c.assertInvariants({
      transactionIds: leftover ? [tx, failedTx] : [tx],
    })
  })

  it("hands runs over safely when database latency spikes past the lease", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { sleepMs: 500, node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "invoke" })
    c.postgresLatency("server-1", 1_500)
    await new Promise((resolve) => setTimeout(resolve, 4_000))
    c.restorePostgres("server-1")

    await c.waitForRun(tx, "succeeded", 40_000)
    await c.assertInvariants()
  })

  it("survives every node losing its database sessions at once", async () => {
    const c = cluster()
    const txs = Array.from({ length: 6 }, () => c.tx())
    // `run` returns once the run parked, with its background step on a worker.
    await Promise.all(
      txs.map((tx, i) =>
        c.node(i % 2 ? "server-1" : "server-2").run(WF.background, tx, {
          script: { "background-work": { sleepMs: 400 } },
        })
      )
    )
    for (const node of topology) {
      await c.terminateBackends(node.name)
    }

    await Promise.all(txs.map((tx) => c.waitForRun(tx, "succeeded", 40_000)))
    await c.assertInvariants()
  })
})
