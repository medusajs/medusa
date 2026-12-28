import { Pool } from "pg"
import {
  databaseNow,
  FINAL_RUN_STATUSES,
  fixtureOutput,
  readRunTrees,
  readTimers,
  RunRow,
} from "./inspect"
import { JournalEntry, PublishedEvent, readEvents, readJournal } from "./journal"

export interface InvariantScope {
  /**
   * The runs to check: these transactions and every run below them.
   */
  transactionIds: string[]
  /**
   * Nodes that are running; a lease or a background step held by any other
   * node is held by a dead one.
   */
  liveNodes: string[]
  /**
   * Transactions allowed to stay unfinished, such as runs waiting on purpose
   * for an outside completion.
   */
  unfinished?: string[]
}

const isFinal = (run: RunRow) => FINAL_RUN_STATUSES.includes(run.status)

const describeSteps = (run: RunRow) =>
  run.steps.map((s) => `${s.stepId}=${s.status}#${s.attempt}`).join(", ")

/**
 * The engine's guarantees, checked against the database and the journal of
 * what handlers did. Returns one line per violation.
 *
 * 1. A run that is not finished can always be found: it has a live lease, a
 *    due timer, or a step waiting on something outside.
 * 2. Every step attempt that started was succeeded, re-run or compensated.
 * 3. Every step whose handler returned is compensated when its run is
 *    compensated or cancelled, after it ran, and steps of a succeeded run are
 *    never compensated.
 * 4. A stored output comes from the attempt the step is at, on the node that
 *    journaled it: an instance that lost a run cannot overwrite it.
 * 5. Events are only published for succeeded root runs, and only from the
 *    attempt that succeeded.
 * 6. A finished run leaves no timers and no staged events behind.
 */
export async function checkInvariants(
  pool: Pool,
  scope: InvariantScope
): Promise<string[]> {
  const problems: string[] = []
  const runs = await readRunTrees(pool, scope.transactionIds)
  const timers = await readTimers(pool)
  const now = await databaseNow(pool)
  const journal = await readJournal(pool)
  const events = await readEvents(pool)
  const live = new Set(scope.liveNodes)
  const unfinishedAllowed = new Set(scope.unfinished ?? [])
  const byId = new Map(runs.map((run) => [run.id, run]))

  for (const transactionId of scope.transactionIds) {
    if (!runs.some((run) => run.transactionId === transactionId)) {
      problems.push(`no run found for transaction ${transactionId}`)
    }
  }

  for (const run of runs) {
    const root = rootOf(run, byId)
    const entries = journal.filter((entry) => entry.runId === run.id)
    if (!isFinal(run)) {
      checkFindable(run, runs, timers, now, live, problems)
      if (!unfinishedAllowed.has(root.transactionId)) {
        problems.push(
          `run ${label(run)} is ${run.status}, expected it to finish (steps: ${describeSteps(run)})`
        )
      }
      continue
    }
    checkStartedSteps(run, entries, problems)
    checkCompensation(run, entries, problems)
    checkOutputs(run, entries, problems)
    if (timers.some((timer) => timer.runId === run.id)) {
      problems.push(
        `finished run ${label(run)} still has timers: ${timers
          .filter((t) => t.runId === run.id)
          .map((t) => t.kind)
          .join(", ")}`
      )
    }
  }

  await checkOutbox(pool, runs, problems)
  checkEvents(runs, byId, events, problems)
  return problems
}

function label(run: RunRow) {
  return `${run.workflowId}/${run.transactionId} (${run.id})`
}

function rootOf(run: RunRow, byId: Map<string, RunRow>) {
  let current = run
  while (current.parentRunId && byId.has(current.parentRunId)) {
    current = byId.get(current.parentRunId)!
  }
  return current
}

function checkFindable(
  run: RunRow,
  runs: RunRow[],
  timers: Awaited<ReturnType<typeof readTimers>>,
  now: Date,
  live: Set<string>,
  problems: string[]
) {
  const leased =
    !!run.leaseOwner &&
    !!run.leaseExpiresAt &&
    run.leaseExpiresAt > now &&
    live.has(run.leaseOwner)
  const timed = timers.some((timer) => timer.runId === run.id)
  const waits = run.steps.some((step) => {
    if (step.status === "retry_scheduled") {
      return true
    }
    if (step.status !== "waiting") {
      return false
    }
    if (step.owner && !live.has(step.owner)) {
      return false
    }
    const child = runs.find(
      (candidate) =>
        candidate.parentRunId === run.id && candidate.parentStepId === step.stepId
    )
    return !child || !isFinal(child)
  })
  if (!leased && !timed && !waits) {
    problems.push(
      `run ${label(run)} is ${run.status} with no live lease, timer or outside wait (steps: ${describeSteps(run)})`
    )
  }
}

function checkStartedSteps(
  run: RunRow,
  entries: JournalEntry[],
  problems: string[]
) {
  const started = new Set(
    entries.filter((e) => e.phase === "invoke").map((e) => e.step!)
  )
  for (const stepId of started) {
    const step = run.steps.find((s) => s.stepId === stepId)
    const status = step?.status
    if (run.status === "succeeded") {
      if (!["succeeded", "skipped", "failed", "timed_out"].includes(status!)) {
        problems.push(`step ${stepId} of succeeded run ${label(run)} is ${status}`)
      }
    } else if (
      (run.status === "compensated" || run.status === "cancelled") &&
      status !== "compensated" &&
      status !== "compensation_failed"
    ) {
      problems.push(
        `step ${stepId} of ${run.status} run ${label(run)} started but is ${status}, not compensated`
      )
    }
  }
}

function checkCompensation(
  run: RunRow,
  entries: JournalEntry[],
  problems: string[]
) {
  const compensations = entries.filter((e) => e.phase === "compensate")
  if (run.status === "succeeded") {
    for (const entry of compensations) {
      problems.push(
        `step ${entry.step} of succeeded run ${label(run)} was compensated on ${entry.node}`
      )
    }
    return
  }
  if (run.status !== "compensated" && run.status !== "cancelled") {
    return
  }
  const returned = new Map<string, number>()
  for (const entry of entries) {
    if (entry.phase === "invoke_done") {
      returned.set(entry.step!, entry.id)
    }
  }
  for (const [stepId, lastReturn] of returned) {
    const after = compensations.some(
      (entry) => entry.step === stepId && entry.id > lastReturn
    )
    if (!after) {
      problems.push(
        `step ${stepId} of ${run.status} run ${label(run)} returned but its compensation never ran after it`
      )
    }
  }
}

function checkOutputs(run: RunRow, entries: JournalEntry[], problems: string[]) {
  for (const step of run.steps) {
    const output = fixtureOutput(step.output)
    if (!output || output.step !== step.stepId) {
      continue
    }
    if (step.status === "succeeded" && output.attempt !== step.attempt) {
      problems.push(
        `step ${step.stepId} of ${label(run)} is at attempt ${step.attempt} but stores the output of attempt ${output.attempt}`
      )
    }
    const journaled = entries.some(
      (entry) =>
        entry.phase === "invoke_done" &&
        entry.step === step.stepId &&
        entry.attempt === output.attempt &&
        entry.node === output.node
    )
    if (!journaled) {
      problems.push(
        `step ${step.stepId} of ${label(run)} stores an output from ${output.node} attempt ${output.attempt} that no handler returned`
      )
    }
  }
}

async function checkOutbox(pool: Pool, runs: RunRow[], problems: string[]) {
  const finished = runs.filter(isFinal).map((run) => run.id)
  if (!finished.length) {
    return
  }
  const { rows } = await pool.query(
    `SELECT run_id, count(*)::int AS count FROM workflow_outbox
     WHERE run_id = ANY($1) AND status = 'staged' AND deleted_at IS NULL
     GROUP BY run_id`,
    [finished]
  )
  for (const row of rows) {
    problems.push(
      `finished run ${row.run_id} left ${row.count} staged outbox messages`
    )
  }
}

function checkEvents(
  runs: RunRow[],
  byId: Map<string, RunRow>,
  events: PublishedEvent[],
  problems: string[]
) {
  for (const event of events) {
    if (event.name !== "e2e.step") {
      continue
    }
    const run = byId.get(event.data?.runId)
    if (!run) {
      continue
    }
    const root = rootOf(run, byId)
    if (isFinal(root) && root.status !== "succeeded") {
      problems.push(
        `event from step ${event.data.step} of ${label(run)} was published although its root run is ${root.status}`
      )
      continue
    }
    const step = run.steps.find((s) => s.stepId === event.data.step)
    if (step && isFinal(run) && step.attempt !== event.data.attempt) {
      problems.push(
        `event from attempt ${event.data.attempt} of step ${step.stepId} of ${label(run)} was published, but attempt ${step.attempt} is the one that counts`
      )
    }
  }
}
