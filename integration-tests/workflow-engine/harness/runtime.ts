import { setTimeout as wait } from "timers/promises"
import { Pool } from "pg"
import type { JournalPhase } from "./journal"

/**
 * What one step does on a run, read from the run's input
 * (`input.script[stepName]`), so a few workflow shapes serve every scenario.
 * `node` and `attempt` narrow when the behaviour applies.
 */
export interface StepBehaviour {
  /**
   * Throws on the first `failTimes` attempts.
   */
  failTimes?: number
  /**
   * Throws on every attempt.
   */
  failAlways?: boolean
  /**
   * Fails permanently, without retries.
   */
  permanent?: boolean
  sleepMs?: number
  /**
   * Records `reached`, then blocks until the test opens this gate.
   */
  gate?: string
  /**
   * Exits the node process with code 137 once the handler started, as a
   * crash does.
   */
  exit?: boolean
  /**
   * Emits an `e2e.step` event in the run's event group.
   */
  emit?: boolean
  /**
   * Only on this node.
   */
  node?: string
  /**
   * Only on this attempt, or these attempts.
   */
  attempt?: number | number[]
}

export interface StepScript extends StepBehaviour {
  compensate?: StepBehaviour
}

export type Script = Record<string, StepScript>

interface NodeRuntime {
  node: string
  journal: Pool
}

let runtime: NodeRuntime | undefined

export function setNodeRuntime(value: NodeRuntime) {
  runtime = value
}

export function nodeRuntime(): NodeRuntime {
  if (!runtime) {
    throw new Error("The node runtime is not set: fixtures only run in nodes")
  }
  return runtime
}

export interface JournalRecord {
  runId?: string | null
  transactionId?: string | null
  workflowId?: string | null
  step?: string | null
  attempt?: number | null
  phase: JournalPhase
  payload?: unknown
}

export async function record(entry: JournalRecord) {
  const { node, journal } = nodeRuntime()
  await journal.query(
    `INSERT INTO e2e_journal
       (node, run_id, transaction_id, workflow_id, step, attempt, phase, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      node,
      entry.runId ?? null,
      entry.transactionId ?? null,
      entry.workflowId ?? null,
      entry.step ?? null,
      entry.attempt ?? null,
      entry.phase,
      entry.payload === undefined ? null : JSON.stringify(entry.payload),
    ]
  )
}

/**
 * Records the exit and leaves at once, without shutdown hooks, as a crash
 * does. The journal write is awaited so the test sees why the node died.
 */
export async function crash(reason: JournalRecord) {
  await record({ ...reason, phase: "exit" }).catch(() => undefined)
  process.exit(137)
}

export async function gateOpen(name: string) {
  const { rowCount } = await nodeRuntime().journal.query(
    `SELECT 1 FROM e2e_gate WHERE name = $1 OR name = '*'`,
    [name]
  )
  return (rowCount ?? 0) > 0
}

export interface StepCall {
  runId?: string
  transactionId?: string
  workflowId: string
  step: string
  attempt: number
}

export class ScriptedFailure extends Error {
  constructor(
    message: string,
    readonly permanent = false
  ) {
    super(message)
    this.name = "ScriptedFailure"
  }
}

function applies(behaviour: StepBehaviour | undefined, attempt: number) {
  if (!behaviour) {
    return false
  }
  if (behaviour.node && behaviour.node !== nodeRuntime().node) {
    return false
  }
  if (behaviour.attempt !== undefined) {
    const attempts = Array.isArray(behaviour.attempt)
      ? behaviour.attempt
      : [behaviour.attempt]
    if (!attempts.includes(attempt)) {
      return false
    }
  }
  return true
}

/**
 * Plays a step's scripted behaviour around the journal: records the start,
 * then the gate and sleep, emits the step's event if the script asks (before
 * any scripted crash or failure, so a failed attempt has events to drop), then
 * the crash or failure, then the end. Throws a `ScriptedFailure` for a
 * scripted failure.
 */
export async function perform(
  call: StepCall,
  action: "invoke" | "compensate",
  script: StepScript | undefined,
  hooks: { emit?: () => Promise<void> } = {}
) {
  const behaviour = action === "invoke" ? script : script?.compensate
  const base = { ...call }
  await record({ ...base, phase: action })

  const active = applies(behaviour, call.attempt)
  if (active && behaviour!.gate) {
    await record({
      ...base,
      phase: "reached",
      payload: { gate: behaviour!.gate },
    })
    while (!(await gateOpen(behaviour!.gate))) {
      await wait(25)
    }
  }
  if (active && behaviour!.sleepMs) {
    await wait(behaviour!.sleepMs)
  }
  if (action === "invoke" && script?.emit && hooks.emit) {
    await hooks.emit()
  }

  if (active) {
    const b = behaviour!
    if (b.exit) {
      await crash({ ...base, payload: { action } })
    }
    const fails =
      b.failAlways || b.permanent || (b.failTimes ?? 0) >= call.attempt
    if (fails) {
      await record({ ...base, phase: `${action}_failed` })
      throw new ScriptedFailure(
        `${call.step} ${action} failed on attempt ${call.attempt}`,
        !!b.permanent
      )
    }
  }

  await record({ ...base, phase: `${action}_done` })
}
