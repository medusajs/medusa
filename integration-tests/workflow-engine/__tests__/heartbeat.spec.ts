import { WF } from "../fixtures/names"
import { entriesOf, isWorker, nodesOf } from "../harness/assertions"
import { useCluster } from "../harness/cluster"
import { fixtureOutput } from "../harness/inspect"
import { waitFor } from "../harness/wait"

/**
 * Nodes that are alive but stop renewing their leases: frozen, cut off from
 * Postgres, or with failing heartbeats. Their runs must move to another node,
 * and when they come back nothing they write may land.
 */
describe("heartbeats and leases", () => {
  const cluster = useCluster({
    label: "heartbeat",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
    ],
  })

  /**
   * Starts a linear run on server-1 that blocks in `linear-b` there only, and
   * waits until it does.
   */
  async function blockedOnServer(gate: string) {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.linear, tx, {
      script: { "linear-b": { gate, node: "server-1" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
    return tx
  }

  /**
   * After the run finished elsewhere, lets the stale handler on server-1
   * return and checks that nothing it wrote landed.
   */
  async function expectFencedOff(tx: string, gate: string) {
    const c = cluster()
    await c.openGate(gate)
    await c.waitForJournal({
      transactionId: tx,
      step: "linear-b",
      phase: "invoke_done",
      node: "server-1",
    })
    // Give the stale process time to try its commit.
    await new Promise((resolve) => setTimeout(resolve, 1_000))

    const run = await c.runOf(tx)
    expect(run?.status).toBe("succeeded")
    const b = run!.steps.find((step) => step.stepId === "linear-b")!
    expect(fixtureOutput(b.output)?.node).not.toBe("server-1")
    const journal = await c.journal(tx)
    for (const step of ["linear-c", "linear-d"]) {
      expect(nodesOf(journal, step).every(isWorker)).toBe(true)
      expect(nodesOf(journal, step, "invoke_done")).toHaveLength(1)
    }
    await c.assertInvariants()
  }

  it("moves the run of a frozen node and refuses its writes when it wakes up", async () => {
    const c = cluster()
    const tx = await blockedOnServer("freeze")
    c.node("server-1").freeze()

    await c.waitForRun(tx, "succeeded")
    c.node("server-1").thaw()
    await expectFencedOff(tx, "freeze")
  })

  it("moves the run of a node whose heartbeats fail while its checkpoints still work", async () => {
    const c = cluster()
    await c.node("server-1").addFault({
      method: "heartbeat",
      action: "throw",
      times: 0,
    })
    const tx = await blockedOnServer("heartbeat")

    await c.waitForRun(tx, "succeeded")
    await expectFencedOff(tx, "heartbeat")
  })

  it("moves the run of a node whose heartbeats hang", async () => {
    const c = cluster()
    await c.node("server-1").addFault({ method: "heartbeat", action: "hang", times: 0 })
    const tx = await blockedOnServer("heartbeat-hang")

    await c.waitForRun(tx, "succeeded")
    await expectFencedOff(tx, "heartbeat-hang")
  })

  it("moves the run of a node that lost its route to Postgres, and fences it after the route is back", async () => {
    const c = cluster()
    const tx = await blockedOnServer("blackhole")
    c.blackholePostgres("server-1")

    await c.waitForRun(tx, "succeeded")
    c.restorePostgres("server-1")
    await expectFencedOff(tx, "blackhole")
  })

  it("keeps a run on a node whose database is slow but within the lease", async () => {
    const c = cluster()
    const tx = c.tx()
    // 100ms round trips against a 1.2s lease and 200ms heartbeats: about 2.5s
    // round trips at the module's default timings.
    c.postgresLatency("server-1", 50)
    await c.node("server-1").run(WF.linear, tx, {
      script: { "linear-b": { sleepMs: 2_500 } },
    })

    await c.waitForRun(tx, "succeeded")
    const journal = await c.journal(tx)
    for (const step of ["linear-a", "linear-b", "linear-c", "linear-d"]) {
      expect(nodesOf(journal, step)).toEqual(["server-1"])
    }
    await c.assertInvariants()
  })

  it("keeps a run whose node had its database sessions killed", async () => {
    const c = cluster()
    const tx = await blockedOnServer("terminated")
    expect(await c.terminateBackends("server-1")).toBeGreaterThan(0)
    await c.openGate("terminated")

    await c.waitForRun(tx, "succeeded")
    expect(
      entriesOf(await c.journal(tx), "linear-b", "invoke_done").map((e) => e.node)
    ).toEqual(["server-1"])
    await c.assertInvariants()
  })

  it("elects another reaper when the reaper dies, and recovers runs without it", async () => {
    const c = cluster()
    const reaper = async () => {
      const { rows } = await c.pool.query(
        `SELECT min(id) AS id FROM workflow_worker
         WHERE mode <> 'server' AND heartbeat_at > now() - interval '1 second'`
      )
      return rows[0]?.id as string | undefined
    }
    expect(await reaper()).toBe("worker-1")

    const tx = await blockedOnServer("reaper")
    await c.node("worker-1").kill()
    await c.node("server-1").kill()

    await waitFor("worker-2 to be the reaper", reaper, (id) => id === "worker-2")
    await c.waitForRun(tx, "succeeded")
    expect(nodesOf(await c.journal(tx), "linear-d")).toEqual(["worker-2"])
    await c.assertInvariants()
  })

  it("does not take over a long compensation whose node keeps heartbeating", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.linear, tx, {
      script: {
        "linear-d": { permanent: true },
        "linear-b": { compensate: { sleepMs: 3_000 } },
      },
    })

    await c.waitForRun(tx, "compensated")
    const journal = await c.journal(tx)
    expect(nodesOf(journal, "linear-b", "compensate")).toEqual(["server-1"])
    await c.assertInvariants()
  })
})
