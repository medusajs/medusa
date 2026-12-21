import { WF } from "../fixtures/names"
import { Cluster, NodeSpec } from "../harness/cluster"
import { readRunTrees } from "../harness/inspect"
import { seeded, Random } from "../harness/random"
import type { Script, StepScript } from "../harness/runtime"
import { waitFor } from "../harness/wait"

/**
 * Seeded random histories: a mixed workload on a server/worker cluster while
 * nodes are killed, frozen, shut down and partitioned from Postgres and
 * Redis. Afterwards every fault is healed, waiting steps are completed, and
 * the engine's guarantees must hold for every run.
 *
 * E2E_CHAOS_SEEDS (comma separated) picks the histories, E2E_CHAOS_DURATION_MS
 * how long faults are injected for each. A failing seed is printed and
 * replays the same choices (timing still varies between runs).
 */
const DURATION_MS = Number(process.env.E2E_CHAOS_DURATION_MS ?? 45_000)
const SEEDS = (process.env.E2E_CHAOS_SEEDS ?? "1,2")
  .split(",")
  .map((seed) => Number(seed.trim()))

const TOPOLOGY: NodeSpec[] = [
  { name: "server-1", mode: "server" },
  { name: "server-2", mode: "server" },
  { name: "worker-1", mode: "worker" },
  { name: "worker-2", mode: "worker" },
  { name: "worker-3", mode: "worker" },
]
const SERVERS = TOPOLOGY.filter((n) => n.mode === "server").map((n) => n.name)

/**
 * Steps each workflow runs, for building random scripts.
 */
const WORKFLOW_STEPS: Record<string, string[]> = {
  [WF.linear]: ["linear-a", "linear-b", "linear-c", "linear-d"],
  [WF.fanout]: [
    "fanout-root",
    "fanout-p1",
    "fanout-p2",
    "fanout-p3",
    "fanout-p4",
    "fanout-p5",
    "fanout-join",
  ],
  [WF.background]: ["background-before", "background-work", "background-after"],
  [WF.nested]: ["nested-a", "child-x", "grandchild-g1", "grandchild-g2", "child-y", "nested-b"],
  [WF.events]: ["events-e1", "events-e2", "events-e3"],
  [WF.retry]: ["retry-work", "retry-after"],
  [WF.async]: ["async-before", "async-after"],
  [WF.complex]: ["complex-start", "complex-left", "complex-right", "complex-finish"],
}

/**
 * Async steps that wait for a completion from outside.
 */
const WAITING_STEPS: Record<string, string> = {
  [WF.async]: "async-confirm",
  [WF.complex]: "complex-confirm",
}

function randomScript(random: Random, workflowId: string): Script {
  const script: Script = {}
  for (const step of WORKFLOW_STEPS[workflowId]) {
    const behaviour: StepScript = {}
    if (random.chance(0.15)) behaviour.failTimes = 1
    if (random.chance(0.03)) behaviour.permanent = true
    if (random.chance(0.2)) behaviour.emit = true
    if (random.chance(0.15)) behaviour.sleepMs = random.int(50, 800)
    if (random.chance(0.05)) behaviour.compensate = { failTimes: 1 }
    if (Object.keys(behaviour).length) {
      script[step] = behaviour
    }
  }
  return script
}

interface HistoryEntry {
  at: number
  action: string
}

class ChaosRun {
  history: HistoryEntry[] = []
  pending: Promise<unknown>[] = []
  started = new Map<string, string>()
  runs: Promise<unknown>[] = []
  rejected = new Set<string>()
  #t0 = Date.now()

  constructor(
    readonly cluster: Cluster,
    readonly random: Random
  ) {}

  log(action: string) {
    this.history.push({ at: Date.now() - this.#t0, action })
  }

  later(ms: number, action: string, fn: () => unknown) {
    this.pending.push(
      new Promise((resolve) => setTimeout(resolve, ms)).then(async () => {
        this.log(action)
        await fn()
      }).catch((error) => this.log(`${action} failed: ${error?.message ?? error}`))
    )
  }

  liveServer() {
    const live = SERVERS.filter((name) => this.cluster.node(name).alive)
    return live.length ? this.random.pick(live) : undefined
  }

  liveWorkers() {
    return TOPOLOGY.filter(
      (n) => n.mode === "worker" && this.cluster.node(n.name).alive
    ).map((n) => n.name)
  }

  async startRun() {
    const server = this.liveServer()
    if (!server) {
      return
    }
    const workflowId = this.random.pick(Object.keys(WORKFLOW_STEPS))
    const tx = this.cluster.tx(`chaos-${workflowId.replace("e2e_", "")}`)
    const input = {
      script: randomScript(this.random, workflowId),
      flag: this.random.chance(0.5),
    }
    this.log(`start ${workflowId} ${tx} on ${server} ${JSON.stringify(input.script)}`)
    this.started.set(tx, workflowId)
    // Awaited in the background: a start whose call is rejected (the server
    // lost Postgres, or died) may have created no run, which is correct.
    this.runs.push(
      this.cluster
        .node(server)
        .run(workflowId, tx, input)
        .catch((error) => {
          this.rejected.add(tx)
          this.log(`run ${tx} rejected: ${error.message}`)
        })
    )
  }

  /**
   * Completes, or sometimes fails, steps waiting for an outside completion.
   */
  async completeWaiting(all = false) {
    const runs = await readRunTrees(this.cluster.pool, [...this.started.keys()])
    for (const run of runs) {
      const stepId = WAITING_STEPS[run.workflowId]
      const step = run.steps.find((s) => s.stepId === stepId && s.status === "waiting")
      if (!step || (!all && !this.random.chance(0.5))) {
        continue
      }
      const server = this.liveServer()
      if (!server) {
        return
      }
      const target = { workflowId: run.workflowId, transactionId: run.transactionId, stepId }
      const fail = !all && this.random.chance(0.15)
      this.log(`${fail ? "fail" : "complete"} ${stepId} of ${run.transactionId} on ${server}`)
      await (fail
        ? this.cluster.node(server).setStepFailure(target, "declined")
        : this.cluster.node(server).setStepSuccess(target)
      ).catch((error) => this.log(`completion failed: ${error.message}`))
    }
  }

  async fault() {
    const c = this.cluster
    const r = this.random
    const node = r.pick(TOPOLOGY.map((n) => n.name))
    const handle = c.node(node)
    const isLastWorker =
      handle.spec.mode === "worker" && this.liveWorkers().length <= 1
    const kind = r.pick([
      "kill",
      "freeze",
      "terminate",
      "cut-postgres",
      "blackhole-postgres",
      "latency",
      "cut-redis",
      "terminate-backends",
      "heartbeat-fault",
      "commit-fault",
    ])
    if (!handle.alive || (isLastWorker && ["kill", "freeze", "terminate"].includes(kind))) {
      return
    }
    const back = r.int(300, 2_500)
    this.log(`${kind} ${node} for ${back}ms`)
    switch (kind) {
      case "kill":
        await handle.kill()
        this.later(back, `restart ${node}`, () => c.restart(node))
        break
      case "freeze":
        handle.freeze()
        this.later(back, `thaw ${node}`, () => handle.thaw())
        break
      case "terminate":
        this.pending.push(
          handle
            .terminate(c.timings.shutdownGraceMs + 5_000)
            .catch(async (error) => {
              this.log(`terminate ${node}: ${error.message}; killing it`)
              await handle.kill()
            })
            .then(() => c.restart(node))
            .then(() => this.log(`restarted ${node}`))
        )
        break
      case "cut-postgres":
        c.cutPostgres(node)
        this.later(back, `restore postgres ${node}`, () => c.restorePostgres(node))
        break
      case "blackhole-postgres":
        c.blackholePostgres(node)
        this.later(back, `restore postgres ${node}`, () => c.restorePostgres(node))
        break
      case "latency":
        c.postgresLatency(node, r.int(20, 120))
        this.later(back, `restore postgres ${node}`, () => c.restorePostgres(node))
        break
      case "cut-redis":
        c.cutRedis(node)
        this.later(back, `restore redis ${node}`, () => c.restoreRedis(node))
        break
      case "terminate-backends":
        await c.terminateBackends(node)
        break
      case "heartbeat-fault":
        await handle.addFault({ method: "heartbeat", action: "throw", times: 0 }).catch(() => undefined)
        this.later(back, `clear faults ${node}`, () => handle.clearFaults())
        break
      case "commit-fault":
        await handle
          .addFault({ method: "commit", action: r.pick(["throw", "throw-after"]), times: 1 })
          .catch(() => undefined)
        break
    }
  }

  async play(durationMs: number) {
    const deadline = Date.now() + durationMs
    while (Date.now() < deadline) {
      const roll = this.random.next()
      if (roll < 0.5) {
        await this.startRun()
      } else if (roll < 0.7) {
        await this.completeWaiting()
      } else {
        await this.fault()
      }
      await new Promise((resolve) => setTimeout(resolve, this.random.int(50, 400)))
    }
    this.log("faults stop")
    await Promise.allSettled(this.pending)
  }

  async summary() {
    const runs = await readRunTrees(this.cluster.pool, [...this.started.keys()])
    const outcomes: Record<string, number> = {}
    for (const run of runs.filter((r) => !r.parentRunId)) {
      outcomes[run.status] = (outcomes[run.status] ?? 0) + 1
    }
    const faults: Record<string, number> = {}
    for (const entry of this.history) {
      const kind = entry.action.split(" ")[0]
      if (!["start", "run", "forget", "complete", "fail", "restart", "thaw", "restore", "clear", "faults", "restarted"].includes(kind)) {
        faults[kind] = (faults[kind] ?? 0) + 1
      }
    }
    return `runs ${JSON.stringify(outcomes)} faults ${JSON.stringify(faults)}`
  }

  /**
   * Heals everything and drives every run to a final state.
   */
  async settle() {
    await this.cluster.heal().catch((error) => this.log(`heal: ${error.message}`))
    await Promise.allSettled(this.runs)
    const created = new Set(
      (await readRunTrees(this.cluster.pool, [...this.started.keys()])).map(
        (run) => run.transactionId
      )
    )
    for (const tx of this.rejected) {
      if (!created.has(tx)) {
        this.log(`forget ${tx}: its start failed and created no run`)
        this.started.delete(tx)
      }
    }
    // heal clears the cluster's transaction list; the history keeps its own.
    this.cluster.transactions = [...this.started.keys()]
    await waitFor(
      "every chaos run to finish",
      async () => {
        await this.completeWaiting(true)
        const runs = await readRunTrees(this.cluster.pool, [...this.started.keys()])
        return runs.filter(
          (run) =>
            !["succeeded", "compensated", "cancelled", "failed"].includes(run.status)
        )
      },
      (unfinished) => unfinished.length === 0,
      { timeoutMs: 120_000, intervalMs: 500 }
    ).catch((error) => this.log(`settle: ${error.message}`))
  }
}

describe.each(SEEDS)("chaos history with seed %i", (seed) => {
  let cluster: Cluster
  let chaos: ChaosRun

  beforeAll(async () => {
    cluster = await Cluster.start({ label: `chaos_${seed}`, nodes: TOPOLOGY })
  }, 120_000)

  afterAll(async () => {
    await cluster?.close()
  }, 60_000)

  it("keeps every guarantee", async () => {
    chaos = new ChaosRun(cluster, seeded(seed))
    try {
      await chaos.play(DURATION_MS)
      await chaos.settle()
      expect(chaos.started.size).toBeGreaterThan(0)
      await cluster.assertInvariants({ settleMs: 60_000 })
      // eslint-disable-next-line no-console
      console.log(await chaos.summary())
    } catch (error) {
      const dir = await cluster.dumpArtifacts(`chaos-seed-${seed}`)
      require("fs").writeFileSync(
        require("path").join(dir, "history.json"),
        JSON.stringify(chaos.history, null, 2)
      )
      throw new Error(
        `Chaos seed ${seed} failed (replay with E2E_CHAOS_SEEDS=${seed}); artifacts and history in ${dir}\n${
          (error as Error).message
        }`
      )
    }
  })
})
