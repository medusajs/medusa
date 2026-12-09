import { ChildProcess, fork } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import { FixtureSet } from "../fixtures/names"
import { dumpArtifacts } from "./artifacts"
import { createTestDatabase, TestDatabase } from "./database"
import { databaseUrl, DB, REDIS_URL, TIMINGS, VERBOSE } from "./env"
import type { StoreFault } from "./faults"
import { readRunTrees, readRuns, RunRow, FINAL_RUN_STATUSES } from "./inspect"
import { checkInvariants } from "./invariants"
import {
  JournalEntry,
  JournalPhase,
  openGate,
  readEvents,
  readJournal,
} from "./journal"
import { FaultProxy } from "./proxy"
import type { Script } from "./runtime"
import { waitFor } from "./wait"

export type NodeMode = "shared" | "server" | "worker"

export interface NodeSpec {
  name: string
  mode: NodeMode
  fixtures?: FixtureSet
}

export interface ClusterOptions {
  label: string
  nodes: NodeSpec[]
  /**
   * Connects nodes through the Redis notifier. Defaults to true.
   */
  notifier?: boolean
  timings?: Partial<typeof TIMINGS>
}

/**
 * `stopping`: sent SIGTERM and not exited yet. A stopping node takes no new
 * work, so `heal` replaces it.
 */
type NodeState = "starting" | "running" | "frozen" | "stopping" | "exited"

/**
 * One node process and the commands the controller sends it.
 */
export class NodeHandle {
  state: NodeState = "starting"
  exitCode: number | null = null
  /**
   * Holds state a test left broken on purpose; `heal` replaces the node.
   */
  poisoned = false
  readonly exited: Promise<number | null>
  #pending = new Map<number, { resolve: Function; reject: Function }>()
  #nextId = 0

  constructor(
    readonly spec: NodeSpec,
    readonly child: ChildProcess
  ) {
    this.exited = new Promise((resolve) => {
      child.on("exit", (code, signal) => {
        this.state = "exited"
        this.exitCode = code ?? (signal === "SIGKILL" ? 137 : null)
        const error = new Error(
          `Node ${spec.name} exited (${code ?? signal}) before replying`
        )
        for (const waiter of this.#pending.values()) {
          waiter.reject(error)
        }
        this.#pending.clear()
        resolve(this.exitCode)
      })
    })
    child.on("message", (message: any) => {
      if (message.ready) {
        this.state = "running"
        return
      }
      const waiter = this.#pending.get(message.id)
      if (waiter) {
        this.#pending.delete(message.id)
        message.error
          ? waiter.reject(new Error(`[${spec.name}] ${message.error.message}`))
          : waiter.resolve(message.result)
      }
    })
  }

  get name() {
    return this.spec.name
  }

  get alive() {
    return this.state === "running" || this.state === "frozen"
  }

  call<T = any>(cmd: string, args?: unknown): Promise<T> {
    if (this.state === "exited") {
      return Promise.reject(new Error(`Node ${this.name} has exited`))
    }
    const id = ++this.#nextId
    return new Promise<T>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      this.child.send({ id, cmd, args }, (error) => {
        if (error && this.#pending.delete(id)) {
          reject(error)
        }
      })
    })
  }

  /**
   * Starts a run and returns once it is started, without waiting for it.
   */
  start(workflowId: string, transactionId: string, input: RunInput = {}) {
    return this.call("run", { workflowId, transactionId, input, await: false })
  }

  /**
   * Runs a workflow and returns what the module's `run` returned: the run's
   * state once it finished or parked.
   */
  run(workflowId: string, transactionId: string, input: RunInput = {}) {
    return this.call<RunSummary>("run", {
      workflowId,
      transactionId,
      input,
      await: true,
    })
  }

  setStepSuccess(target: StepRef, response?: unknown) {
    return this.call("setStepSuccess", { ...target, response })
  }

  setStepFailure(target: StepRef, message?: string) {
    return this.call("setStepFailure", { ...target, message })
  }

  retryStep(target: StepRef) {
    return this.call("retryStep", target)
  }

  cancel(workflowId: string, transactionId: string) {
    return this.call<RunSummary>("cancel", { workflowId, transactionId })
  }

  retryCompensation(workflowId: string, transactionId: string) {
    return this.call("retryCompensation", { workflowId, transactionId })
  }

  subscribe(workflowId: string, transactionId: string) {
    return this.call("subscribe", { workflowId, transactionId })
  }

  finishedSeen(transactionId: string) {
    return this.call<{ state: string; at: number } | null>("finishedSeen", {
      transactionId,
    })
  }

  addFault(fault: StoreFault) {
    if (fault.action === "hang") {
      // A hung store call never returns, even once the fault is cleared.
      this.poisoned = true
    }
    return this.call<{ id: number }>("addFault", fault)
  }

  clearFaults() {
    return this.call("clearFaults")
  }

  /**
   * SIGKILL: the process dies at once, with whatever it was doing.
   */
  async kill() {
    if (this.state === "exited") {
      return
    }
    this.child.kill("SIGCONT")
    this.child.kill("SIGKILL")
    await this.exited
  }

  /**
   * SIGSTOP: the process stops without knowing, as in a long GC pause or a
   * VM freeze. Its heartbeats stop and its leases run out.
   */
  freeze() {
    if (this.state === "running") {
      this.child.kill("SIGSTOP")
      this.state = "frozen"
    }
  }

  thaw() {
    if (this.state === "frozen") {
      this.child.kill("SIGCONT")
      this.state = "running"
    }
  }

  /**
   * SIGTERM: the module's graceful shutdown, as a deploy or scale-down does.
   * Throws when the node is still running after `timeoutMs` (it is left
   * running; `heal` or `close` kills it).
   */
  async terminate(timeoutMs = 15_000) {
    if (this.state === "exited") {
      return this.exitCode
    }
    this.thaw()
    this.child.kill("SIGTERM")
    this.state = "stopping"
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        this.exited,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(
                  `Node ${this.name} did not exit within ${timeoutMs}ms of SIGTERM`
                )
              ),
            timeoutMs
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Shuts the engine down with this grace, then the module, then exits.
   */
  async shutdown(graceMs: number) {
    await this.call("shutdown", { graceMs }).catch(() => undefined)
    return await this.exited
  }
}

export interface RunInput {
  script?: Script
  flag?: boolean
}

export interface StepRef {
  workflowId: string
  transactionId: string
  stepId: string
}

export interface RunSummary {
  status?: string
  result?: unknown
  errors: Array<{ action?: string; handlerType?: string; message: string }>
}

const NODE_ENTRY = path.join(__dirname, "node.ts")

/**
 * A database, Redis, a fault proxy in front of each, and a set of node
 * processes running the workflows module against them.
 */
export class Cluster {
  readonly nodes = new Map<string, NodeHandle>()
  readonly pgProxy: FaultProxy
  readonly redisProxies = new Map<string, FaultProxy>()
  readonly logsDir: string
  readonly timings: typeof TIMINGS
  /**
   * Transactions started in the current test, which invariants check.
   */
  transactions: string[] = []
  #txCounter = 0
  #specs: NodeSpec[]

  private constructor(
    readonly options: ClusterOptions,
    readonly db: TestDatabase
  ) {
    this.timings = { ...TIMINGS, ...options.timings }
    this.#specs = [...options.nodes]
    this.pgProxy = new FaultProxy({ name: "postgres", target: DB })
    this.logsDir = fs.mkdtempSync(path.join(os.tmpdir(), `${db.name}-`))
  }

  static async start(options: ClusterOptions) {
    const db = await createTestDatabase(options.label)
    const cluster = new Cluster(options, db)
    try {
      await cluster.pgProxy.listen()
      await Promise.all(options.nodes.map((spec) => cluster.spawn(spec)))
    } catch (error) {
      await cluster.close().catch(() => undefined)
      throw error
    }
    return cluster
  }

  get pool() {
    return this.db.pool
  }

  node(name: string) {
    const handle = this.nodes.get(name)
    if (!handle) {
      throw new Error(`No node ${name}`)
    }
    return handle
  }

  get liveNodes() {
    return [...this.nodes.values()].filter((n) => n.alive).map((n) => n.name)
  }

  /**
   * A transaction id unique to this cluster, recorded for the invariants.
   */
  tx(prefix = "tx") {
    const id = `${prefix}-${++this.#txCounter}-${Date.now().toString(36)}`
    this.transactions.push(id)
    return id
  }

  async spawn(spec: NodeSpec): Promise<NodeHandle> {
    const existing = this.nodes.get(spec.name)
    if (existing?.alive) {
      throw new Error(`Node ${spec.name} is already running`)
    }
    let redisUrl = ""
    if (this.options.notifier !== false) {
      let proxy = this.redisProxies.get(spec.name)
      if (!proxy) {
        const target = new URL(REDIS_URL)
        proxy = new FaultProxy({
          name: `redis-${spec.name}`,
          target: { host: target.hostname, port: Number(target.port || 6379) },
          identity: spec.name,
        })
        await proxy.listen()
        this.redisProxies.set(spec.name, proxy)
      }
      redisUrl = `redis://127.0.0.1:${proxy.port}`
    }

    const log = fs.createWriteStream(path.join(this.logsDir, `${spec.name}.log`), {
      flags: "a",
    })
    const child = fork(NODE_ENTRY, [], {
      execArgv: ["-r", "ts-node/register/transpile-only"],
      env: {
        ...process.env,
        MEDUSA_FF_WORKFLOW_ENGINE_V2: "true",
        NODE_NAME: spec.name,
        MODE: spec.mode,
        FIXTURES: spec.fixtures ?? "base",
        DATABASE_URL: databaseUrl(
          this.db.name,
          { host: "127.0.0.1", port: this.pgProxy.port },
          spec.name
        ),
        JOURNAL_URL: databaseUrl(this.db.name),
        REDIS_URL: redisUrl,
        TIMINGS: JSON.stringify(this.timings),
        TS_NODE_SKIP_PROJECT: "true",
        TS_NODE_COMPILER_OPTIONS: JSON.stringify({
          module: "node16",
          moduleResolution: "node16",
          target: "es2021",
          esModuleInterop: true,
          experimentalDecorators: true,
        }),
      },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    })
    child.stdout!.pipe(log)
    child.stderr!.pipe(log)
    if (VERBOSE) {
      child.stdout!.pipe(process.stdout)
      child.stderr!.pipe(process.stderr)
    }

    const handle = new NodeHandle(spec, child)
    this.nodes.set(spec.name, handle)
    await Promise.race([
      waitFor(
        `node ${spec.name} to boot`,
        async () => handle.state,
        (state) => state === "running",
        { timeoutMs: 60_000 }
      ),
      handle.exited.then((code) => {
        throw new Error(
          `Node ${spec.name} exited with ${code} while booting; see ${this.logsDir}/${spec.name}.log`
        )
      }),
    ])
    return handle
  }

  /**
   * Starts a node again after it exited, with the same name (and so the same
   * instance id), optionally with another mode or fixture set.
   */
  async restart(name: string, overrides: Partial<NodeSpec> = {}) {
    const previous = this.nodes.get(name)
    if (previous?.alive) {
      await previous.kill()
    }
    const spec = { ...(previous?.spec ?? { name, mode: "shared" }), ...overrides }
    return await this.spawn(spec)
  }

  // Network faults, per node.
  cutPostgres(node: string) {
    this.pgProxy.cut(node)
  }
  blackholePostgres(node: string) {
    this.pgProxy.blackhole(node)
  }
  postgresLatency(node: string, ms: number) {
    this.pgProxy.latency(node, ms)
  }
  restorePostgres(node: string) {
    this.pgProxy.restore(node)
  }
  cutRedis(node: string) {
    this.redisProxies.get(node)?.cut(node)
  }
  restoreRedis(node: string) {
    this.redisProxies.get(node)?.restore(node)
  }

  /**
   * Kills the node's server-side Postgres sessions, as a database failover or
   * an idle-connection killer does.
   */
  async terminateBackends(node: string) {
    const { rows } = await this.pool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = $1 AND application_name = $2`,
      [this.db.name, node]
    )
    return rows.length
  }

  openGate(name: string) {
    return openGate(this.pool, name)
  }

  journal(transactionId?: string) {
    return readJournal(this.pool, { transactionId })
  }

  events() {
    return readEvents(this.pool)
  }

  async runOf(transactionId: string): Promise<RunRow | undefined> {
    const runs = await readRuns(this.pool, { transactionIds: [transactionId] })
    return runs.find((run) => !run.parentRunId) ?? runs[0]
  }

  runTree(transactionId: string) {
    return readRunTrees(this.pool, [transactionId])
  }

  /**
   * Waits for the run of the transaction to reach one of the statuses (any
   * final status by default).
   */
  async waitForRun(
    transactionId: string,
    statuses: string | string[] = FINAL_RUN_STATUSES,
    timeoutMs = 30_000
  ) {
    const wanted = Array.isArray(statuses) ? statuses : [statuses]
    return (await waitFor(
      `run ${transactionId} to be ${wanted.join(" or ")}`,
      () => this.runOf(transactionId),
      (run) => !!run && wanted.includes(run.status),
      { timeoutMs }
    ))!
  }

  async waitForStep(
    transactionId: string,
    stepId: string,
    statuses: string | string[],
    timeoutMs = 20_000
  ) {
    const wanted = Array.isArray(statuses) ? statuses : [statuses]
    return await waitFor(
      `step ${stepId} of ${transactionId} to be ${wanted.join(" or ")}`,
      async () => {
        const runs = await this.runTree(transactionId)
        for (const run of runs) {
          const step = run.steps.find((s) => s.stepId === stepId)
          if (step) {
            return step
          }
        }
        return undefined
      },
      (step) => !!step && wanted.includes(step.status),
      { timeoutMs }
    )
  }

  /**
   * Waits for `count` journal entries that match.
   */
  async waitForJournal(
    match: {
      transactionId?: string
      step?: string
      phase: JournalPhase
      node?: string
      attempt?: number
    },
    count = 1,
    timeoutMs = 20_000
  ): Promise<JournalEntry[]> {
    return await waitFor(
      `${count} journal entr${count === 1 ? "y" : "ies"} ${JSON.stringify(match)}`,
      async () =>
        (await readJournal(this.pool, { phase: match.phase })).filter(
          (entry) =>
            (!match.transactionId ||
              entry.transactionId === match.transactionId) &&
            (!match.step || entry.step === match.step) &&
            (!match.node || entry.node === match.node) &&
            (!match.attempt || entry.attempt === match.attempt)
        ),
      (entries) => entries.length >= count,
      { timeoutMs }
    )
  }

  /**
   * Checks the engine's guarantees over the transactions started in this test
   * (see `checkInvariants`), once their runs settled.
   */
  async assertInvariants(
    options: { unfinished?: string[]; transactionIds?: string[]; settleMs?: number } = {}
  ) {
    const transactionIds = options.transactionIds ?? this.transactions
    const unfinished = new Set(options.unfinished ?? [])
    await waitFor(
      "runs to settle",
      () => readRunTrees(this.pool, transactionIds),
      (runs) =>
        runs.every(
          (run) =>
            FINAL_RUN_STATUSES.includes(run.status) ||
            unfinished.has(run.transactionId) ||
            runs.some(
              (root) =>
                unfinished.has(root.transactionId) && run.parentRunId === root.id
            )
        ),
      { timeoutMs: options.settleMs ?? 30_000 }
    ).catch(() => undefined)
    const problems = await checkInvariants(this.pool, {
      transactionIds,
      liveNodes: this.liveNodes,
      unfinished: [...unfinished],
    })
    if (problems.length) {
      throw new Error(`Invariant violations:\n- ${problems.join("\n- ")}`)
    }
  }

  /**
   * Puts the cluster back to its starting shape between tests: faults
   * cleared, frozen nodes thawed, exited, stopping, poisoned or replaced nodes
   * started again. `restartAll` starts every node again, so whatever a failed
   * test left behind cannot fail the next one.
   */
  async heal(options: { restartAll?: boolean } = {}) {
    // Releases handlers the test left blocked, so they do not hold runs into
    // the next test.
    await this.pool.query(`INSERT INTO e2e_gate (name) VALUES ('*') ON CONFLICT DO NOTHING`)
    await new Promise((resolve) => setTimeout(resolve, 150))
    await this.pool.query(`DELETE FROM e2e_gate WHERE name = '*'`)
    for (const name of this.nodes.keys()) {
      this.pgProxy.restore(name)
      this.redisProxies.get(name)?.restore(name)
    }
    for (const node of this.nodes.values()) {
      node.thaw()
      if (node.alive) {
        await node.clearFaults().catch(() => undefined)
      }
    }
    for (const spec of this.#specs) {
      const node = this.nodes.get(spec.name)
      const sameSpec =
        node &&
        node.spec.mode === spec.mode &&
        (node.spec.fixtures ?? "base") === (spec.fixtures ?? "base")
      if (!node?.alive || !sameSpec || node.poisoned || options.restartAll) {
        await node?.kill()
        // Spawned from the declared spec, not merged into the node's current
        // one: a test that moved a node to other fixtures must not leave it there.
        await this.spawn(spec)
      }
    }
    for (const [name, node] of this.nodes) {
      if (!this.#specs.some((spec) => spec.name === name)) {
        await node.kill()
        this.nodes.delete(name)
      }
    }
    this.transactions = []
  }

  async dumpArtifacts(test: string) {
    return await dumpArtifacts({
      pool: this.pool,
      database: this.db.name,
      test,
      logsDir: this.logsDir,
      extra: { transactions: this.transactions, live: this.liveNodes },
    })
  }

  async close() {
    await Promise.all([...this.nodes.values()].map((node) => node.kill()))
    await this.pgProxy.close()
    await Promise.all([...this.redisProxies.values()].map((p) => p.close()))
    await this.db.drop()
    // Logs of failed tests were copied with their artifacts.
    fs.rmSync(this.logsDir, { recursive: true, force: true })
  }
}

/**
 * Runs a describe block's tests against one cluster: started before them,
 * healed after each (keeping artifacts of failed tests), closed after all.
 */
export function useCluster(options: ClusterOptions) {
  let cluster: Cluster | undefined
  beforeAll(async () => {
    cluster = await Cluster.start(options)
  }, 120_000)
  afterEach(async () => {
    if (!cluster) {
      return
    }
    const test = (global as any).__E2E_TEST__
    if (test?.failed) {
      const dir = await cluster.dumpArtifacts(test.name)
      // eslint-disable-next-line no-console
      console.error(`Artifacts of "${test.name}": ${dir}`)
    }
    await cluster.heal({ restartAll: !!test?.failed })
  }, 120_000)
  afterAll(async () => {
    await cluster?.close()
  }, 60_000)
  return () => {
    if (!cluster) {
      throw new Error("The cluster is not started")
    }
    return cluster
  }
}
