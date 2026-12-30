import { Pool } from "pg"

/**
 * Tables the suite owns, next to the engine's. Nodes write to them over a
 * direct connection that faults never touch, so the evidence of what ran
 * survives the partitions a test injects.
 *
 * - `e2e_journal`: every handler start and end, compensation, gate reached and
 *   fault fired, with the node that did it.
 * - `e2e_gate`: gates a test opens to let a blocked step continue.
 * - `e2e_event`: events the recording event bus published.
 */
export const JOURNAL_SQL = `
CREATE TABLE IF NOT EXISTS e2e_journal (
  id bigserial PRIMARY KEY,
  node text NOT NULL,
  run_id text,
  transaction_id text,
  workflow_id text,
  step text,
  attempt integer,
  phase text NOT NULL,
  payload jsonb,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS e2e_journal_tx ON e2e_journal (transaction_id);
CREATE TABLE IF NOT EXISTS e2e_gate (
  name text PRIMARY KEY,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS e2e_event (
  id bigserial PRIMARY KEY,
  node text NOT NULL,
  name text NOT NULL,
  data jsonb,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
`

/**
 * What a journal entry records.
 *
 * - `invoke` / `invoke_done` / `invoke_failed`: a step handler started,
 *   returned or threw.
 * - `compensate` / `compensate_done` / `compensate_failed`: the same for its
 *   compensation.
 * - `reached`: a step reached its gate and is blocked on it.
 * - `fault`: a store fault fired on the node.
 * - `exit`: the node is about to exit on purpose (a scripted crash).
 */
export type JournalPhase =
  | "invoke"
  | "invoke_done"
  | "invoke_failed"
  | "compensate"
  | "compensate_done"
  | "compensate_failed"
  | "reached"
  | "fault"
  | "exit"

export interface JournalEntry {
  id: number
  node: string
  runId: string | null
  transactionId: string | null
  workflowId: string | null
  step: string | null
  attempt: number | null
  phase: JournalPhase
  payload: any
  at: Date
}

export interface PublishedEvent {
  id: number
  node: string
  name: string
  data: any
  at: Date
}

export async function readJournal(
  pool: Pool,
  filter: { transactionId?: string; phase?: JournalPhase } = {}
): Promise<JournalEntry[]> {
  const where: string[] = []
  const values: unknown[] = []
  if (filter.transactionId) {
    values.push(filter.transactionId)
    where.push(`transaction_id = $${values.length}`)
  }
  if (filter.phase) {
    values.push(filter.phase)
    where.push(`phase = $${values.length}`)
  }
  const { rows } = await pool.query(
    `SELECT id, node, run_id, transaction_id, workflow_id, step, attempt,
            phase, payload, at
     FROM e2e_journal
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY id`,
    values
  )
  return rows.map((row) => ({
    id: Number(row.id),
    node: row.node,
    runId: row.run_id,
    transactionId: row.transaction_id,
    workflowId: row.workflow_id,
    step: row.step,
    attempt: row.attempt,
    phase: row.phase,
    payload: row.payload,
    at: row.at,
  }))
}

export async function readEvents(pool: Pool): Promise<PublishedEvent[]> {
  const { rows } = await pool.query(
    `SELECT id, node, name, data, at FROM e2e_event ORDER BY id`
  )
  return rows.map((row) => ({ ...row, id: Number(row.id) }))
}

export async function openGate(pool: Pool, name: string) {
  await pool.query(
    `INSERT INTO e2e_gate (name) VALUES ($1) ON CONFLICT DO NOTHING`,
    [name]
  )
}
