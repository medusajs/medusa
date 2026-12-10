import { Pool } from "pg"

export const FINAL_RUN_STATUSES = [
  "succeeded",
  "compensated",
  "cancelled",
  "failed",
]

export interface RunRow {
  id: string
  workflowId: string
  transactionId: string
  status: string
  durability: string
  parentRunId: string | null
  parentStepId: string | null
  metadata: any
  errors: any
  leaseOwner: string | null
  leaseExpiresAt: Date | null
  finishedAt: Date | null
  steps: StepRow[]
}

export interface StepRow {
  runId: string
  stepId: string
  status: string
  attempt: number
  output: any
  error: any
  owner: string | null
}

export interface TimerRow {
  id: string
  kind: string
  runId: string
  stepId: string | null
  workflowId: string
  dueAt: Date
  claimedBy: string | null
}

const parse = (text: string | null) => {
  if (text === null || text === undefined) {
    return null
  }
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/**
 * Runs with their steps, read straight from the engine's tables.
 */
export async function readRuns(
  pool: Pool,
  filter: { transactionIds?: string[]; workflowId?: string } = {}
): Promise<RunRow[]> {
  const where: string[] = ["deleted_at IS NULL"]
  const values: unknown[] = []
  if (filter.transactionIds) {
    values.push(filter.transactionIds)
    where.push(`transaction_id = ANY($${values.length})`)
  }
  if (filter.workflowId) {
    values.push(filter.workflowId)
    where.push(`workflow_id = $${values.length}`)
  }
  const { rows: runs } = await pool.query(
    `SELECT id, workflow_id, transaction_id, status, durability, parent_run_id,
            parent_step_id, metadata, errors, lease_owner, lease_expires_at,
            finished_at
     FROM workflow_run WHERE ${where.join(" AND ")}
     ORDER BY created_at, id`,
    values
  )
  if (!runs.length) {
    return []
  }
  const { rows: steps } = await pool.query(
    `SELECT run_id, step_id, status, attempt, output, error, owner
     FROM workflow_step WHERE run_id = ANY($1) AND deleted_at IS NULL`,
    [runs.map((run) => run.id)]
  )
  const byRun = new Map<string, StepRow[]>()
  for (const step of steps) {
    const list = byRun.get(step.run_id) ?? []
    list.push({
      runId: step.run_id,
      stepId: step.step_id,
      status: step.status,
      attempt: step.attempt,
      output: parse(step.output),
      error: parse(step.error),
      owner: step.owner,
    })
    byRun.set(step.run_id, list)
  }
  return runs.map((run) => ({
    id: run.id,
    workflowId: run.workflow_id,
    transactionId: run.transaction_id,
    status: run.status,
    durability: run.durability,
    parentRunId: run.parent_run_id,
    parentStepId: run.parent_step_id,
    metadata: parse(run.metadata),
    errors: parse(run.errors),
    leaseOwner: run.lease_owner,
    leaseExpiresAt: run.lease_expires_at,
    finishedAt: run.finished_at,
    steps: byRun.get(run.id) ?? [],
  }))
}

/**
 * The runs of the given transactions and every run below them.
 */
export async function readRunTrees(
  pool: Pool,
  transactionIds: string[]
): Promise<RunRow[]> {
  const all = await readRuns(pool)
  const included = new Set(
    all
      .filter((run) => transactionIds.includes(run.transactionId))
      .map((run) => run.id)
  )
  let grew = true
  while (grew) {
    grew = false
    for (const run of all) {
      if (run.parentRunId && included.has(run.parentRunId) && !included.has(run.id)) {
        included.add(run.id)
        grew = true
      }
    }
  }
  return all.filter((run) => included.has(run.id))
}

export async function readTimers(pool: Pool): Promise<TimerRow[]> {
  const { rows } = await pool.query(
    `SELECT id, kind, run_id, step_id, workflow_id, due_at, claimed_by
     FROM workflow_timer WHERE deleted_at IS NULL ORDER BY due_at`
  )
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    runId: row.run_id,
    stepId: row.step_id,
    workflowId: row.workflow_id,
    dueAt: row.due_at,
    claimedBy: row.claimed_by,
  }))
}

export async function databaseNow(pool: Pool): Promise<Date> {
  const { rows } = await pool.query(`SELECT clock_timestamp() AS now`)
  return rows[0].now
}

/**
 * Finds a stored step output the fixtures produced (`{ step, node, attempt }`),
 * wherever the engine nests it.
 */
export function fixtureOutput(
  value: any
): { step: string; node: string; attempt: number } | undefined {
  if (!value || typeof value !== "object") {
    return undefined
  }
  if (
    typeof value.step === "string" &&
    typeof value.node === "string" &&
    typeof value.attempt === "number"
  ) {
    return value
  }
  for (const key of Object.keys(value)) {
    const found = fixtureOutput(value[key])
    if (found) {
      return found
    }
  }
  return undefined
}
