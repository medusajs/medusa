import { createTestDatabase, TestDatabase } from "../harness/database"
import { checkInvariants } from "../harness/invariants"

/**
 * The invariant checker itself, against rows written by hand: a suite whose
 * checker misses violations would pass for the wrong reason.
 */
describe("invariant checker", () => {
  let db: TestDatabase

  beforeAll(async () => {
    db = await createTestDatabase("invariants")
  }, 60_000)

  afterAll(async () => {
    await db?.drop()
  })

  beforeEach(async () => {
    await db.pool.query(
      `TRUNCATE workflow_run, workflow_step, workflow_timer, workflow_outbox,
                e2e_journal, e2e_event`
    )
  })

  async function run(
    id: string,
    status: string,
    extra: { lease?: { owner: string; ms: number }; parent?: string } = {}
  ) {
    await db.pool.query(
      `INSERT INTO workflow_run
         (id, workflow_id, transaction_id, status, durability, definition_hash,
          lease_owner, lease_token, lease_expires_at, parent_run_id)
       VALUES ($1, 'wf', $1, $2, 'full', 'h', $3, $4,
               now() + ($5::text || ' milliseconds')::interval, $6)`,
      [
        id,
        status,
        extra.lease?.owner ?? null,
        extra.lease ? "token" : null,
        String(extra.lease?.ms ?? 0),
        extra.parent ?? null,
      ]
    )
  }

  async function step(runId: string, stepId: string, status: string, attempt = 1, output?: unknown) {
    await db.pool.query(
      `INSERT INTO workflow_step (run_id, step_id, status, attempt, output, has_output)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [runId, stepId, status, attempt, output ? JSON.stringify(output) : null, !!output]
    )
  }

  async function journal(runId: string, stepName: string, phase: string, node = "n1", attempt = 1) {
    await db.pool.query(
      `INSERT INTO e2e_journal (node, run_id, transaction_id, step, attempt, phase)
       VALUES ($1, $2, $2, $3, $4, $5)`,
      [node, runId, stepName, attempt, phase]
    )
  }

  const check = (transactionIds: string[], liveNodes = ["n1"], unfinished: string[] = []) =>
    checkInvariants(db.pool, { transactionIds, liveNodes, unfinished })

  it("passes a consistent succeeded run", async () => {
    await run("r1", "succeeded")
    await step("r1", "a", "succeeded", 1, { step: "a", node: "n1", attempt: 1 })
    await journal("r1", "a", "invoke")
    await journal("r1", "a", "invoke_done")
    expect(await check(["r1"])).toEqual([])
  })

  it("reports an unfinished run nothing will continue", async () => {
    await run("r1", "running", { lease: { owner: "dead", ms: 60_000 } })
    const problems = await check(["r1"], ["n1"], ["r1"])
    expect(problems.join()).toMatch(/no live lease, timer or outside wait/)
  })

  it("accepts an unfinished run with a live lease when allowed", async () => {
    await run("r1", "running", { lease: { owner: "n1", ms: 60_000 } })
    expect(await check(["r1"], ["n1"], ["r1"])).toEqual([])
  })

  it("reports a started step of a compensated run that was not compensated", async () => {
    await run("r1", "compensated")
    await step("r1", "a", "succeeded")
    await journal("r1", "a", "invoke")
    expect((await check(["r1"])).join()).toMatch(/started but is succeeded, not compensated/)
  })

  it("reports a step that returned but whose compensation never ran", async () => {
    await run("r1", "compensated")
    await step("r1", "a", "compensated")
    await journal("r1", "a", "invoke")
    await journal("r1", "a", "invoke_done")
    expect((await check(["r1"])).join()).toMatch(/compensation never ran after it/)
  })

  it("reports a compensation in a succeeded run", async () => {
    await run("r1", "succeeded")
    await step("r1", "a", "succeeded")
    await journal("r1", "a", "compensate")
    expect((await check(["r1"])).join()).toMatch(/of succeeded run .* was compensated/)
  })

  it("reports a stored output that no handler returned", async () => {
    await run("r1", "succeeded")
    await step("r1", "a", "succeeded", 2, { step: "a", node: "stale", attempt: 1 })
    await journal("r1", "a", "invoke", "n1", 2)
    await journal("r1", "a", "invoke_done", "n1", 2)
    const problems = (await check(["r1"])).join()
    expect(problems).toMatch(/stores the output of attempt 1/)
    expect(problems).toMatch(/that no handler returned/)
  })

  it("reports timers and staged events left by a finished run", async () => {
    await run("r1", "succeeded")
    await db.pool.query(
      `INSERT INTO workflow_timer (id, kind, run_id, workflow_id, definition_hash, due_at)
       VALUES ('t1', 'resume', 'r1', 'wf', 'h', now())`
    )
    await db.pool.query(
      `INSERT INTO workflow_outbox (id, group_id, run_id, status, message)
       VALUES ('o1', 'g', 'r1', 'staged', '{}')`
    )
    const problems = (await check(["r1"])).join()
    expect(problems).toMatch(/still has timers/)
    expect(problems).toMatch(/staged outbox messages/)
  })

  it("reports events of a failed root and of attempts that did not count", async () => {
    await run("r1", "compensated")
    await run("r2", "succeeded")
    await step("r2", "a", "succeeded", 2)
    await db.pool.query(
      `INSERT INTO e2e_event (node, name, data) VALUES
         ('n1', 'e2e.step', '{"runId": "r1", "step": "a", "attempt": 1}'),
         ('n1', 'e2e.step', '{"runId": "r2", "step": "a", "attempt": 1}')`
    )
    const problems = (await check(["r1", "r2"])).join()
    expect(problems).toMatch(/root run is compensated/)
    expect(problems).toMatch(/attempt 2 is the one that counts/)
  })

  it("reports a transaction with no run", async () => {
    expect((await check(["missing"])).join()).toMatch(/no run found/)
  })
})
