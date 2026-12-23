import { PostgresStore } from "@medusajs/workflow-engine/postgres"
import { crash, nodeRuntime, record } from "./runtime"

/**
 * A fault injected at a store call inside a node, for the failures a network
 * fault cannot aim at: a crash right before or after a given commit, a commit
 * whose reply is lost, heartbeats failing while checkpoints still work.
 *
 * - `throw`: fails the call without running it.
 * - `throw-after`: runs the call, then fails it (the write happened, the reply
 *   was lost).
 * - `exit-before` / `exit-after`: the node crashes before or after the call.
 * - `delay`: runs the call after `delayMs`.
 * - `hang`: the call never returns.
 */
export interface StoreFault {
  method: FaultMethod
  action: "throw" | "throw-after" | "exit-before" | "exit-after" | "delay" | "hang"
  match?: {
    /**
     * The run the call is for (commit, acquireLease, releaseLease,
     * completeWaitingStep, loadRun).
     */
    transactionId?: string
    /**
     * A commit that writes this step...
     */
    stepId?: string
    /**
     * ...in this status.
     */
    stepStatus?: string
    /**
     * A commit that moves the run to this status.
     */
    runStatus?: string
    /**
     * The run's final commit.
     */
    finished?: boolean
  }
  delayMs?: number
  /**
   * How many calls it fires on. Defaults to 1; 0 is every matching call until
   * cleared.
   */
  times?: number
}

export type FaultMethod =
  | "commit"
  | "createRun"
  | "acquireLease"
  | "releaseLease"
  | "completeWaitingStep"
  | "claimDueTimers"
  | "heartbeat"
  | "loadRun"

interface ActiveFault extends StoreFault {
  id: number
  fired: number
}

const faults: ActiveFault[] = []
let nextId = 1
const runIds = new Map<string, string>()

export function addFault(fault: StoreFault) {
  const active = { ...fault, id: nextId++, fired: 0 }
  faults.push(active)
  return active.id
}

export function clearFaults() {
  faults.length = 0
}

async function runIdOf(transactionId: string) {
  let runId = runIds.get(transactionId)
  if (!runId) {
    const { rows } = await nodeRuntime().journal.query(
      `SELECT id FROM workflow_run WHERE transaction_id = $1
       ORDER BY created_at DESC LIMIT 1`,
      [transactionId]
    )
    runId = rows[0]?.id
    if (runId) {
      runIds.set(transactionId, runId)
    }
  }
  return runId
}

function callRunId(method: FaultMethod, args: any[]): string | undefined {
  switch (method) {
    case "commit":
    case "releaseLease":
      return args[0]?.runId
    case "acquireLease":
    case "completeWaitingStep":
    case "loadRun":
      return args[0]
    default:
      return undefined
  }
}

async function matches(fault: ActiveFault, method: FaultMethod, args: any[]) {
  if (fault.method !== method) {
    return false
  }
  const limit = fault.times ?? 1
  if (limit > 0 && fault.fired >= limit) {
    return false
  }
  const match = fault.match
  if (!match) {
    return true
  }
  if (match.transactionId) {
    const runId =
      method === "createRun"
        ? undefined
        : await runIdOf(match.transactionId)
    if (method === "createRun") {
      if (args[0]?.transactionId !== match.transactionId) {
        return false
      }
    } else if (!runId || callRunId(method, args) !== runId) {
      return false
    }
  }
  if (method === "commit") {
    const changes = args[1] ?? {}
    if (match.finished !== undefined && !!changes.finished !== match.finished) {
      return false
    }
    if (match.runStatus && changes.status !== match.runStatus) {
      return false
    }
    if (match.stepId || match.stepStatus) {
      const step = (changes.steps ?? []).find(
        (s: any) =>
          (!match.stepId || s.stepId === match.stepId) &&
          (!match.stepStatus || s.status === match.stepStatus)
      )
      if (!step) {
        return false
      }
    }
  }
  return true
}

export class InjectedStoreError extends Error {
  constructor(method: string) {
    super(`Injected fault on ${method}`)
    this.name = "InjectedStoreError"
  }
}

/**
 * Wraps the Postgres store's methods once, before the module creates its
 * store, so every instance in the node goes through the active faults.
 */
export function installStoreFaults() {
  const methods: FaultMethod[] = [
    "commit",
    "createRun",
    "acquireLease",
    "releaseLease",
    "completeWaitingStep",
    "claimDueTimers",
    "heartbeat",
    "loadRun",
  ]
  const proto = PostgresStore.prototype as any
  for (const method of methods) {
    const original = proto[method]
    proto[method] = async function (...args: any[]) {
      if (!faults.length) {
        return original.apply(this, args)
      }
      let fault: ActiveFault | undefined
      for (const candidate of faults) {
        if (await matches(candidate, method, args)) {
          fault = candidate
          break
        }
      }
      if (!fault) {
        return original.apply(this, args)
      }
      fault.fired++
      const runId = callRunId(method, args)
      const note = {
        runId,
        phase: "fault" as const,
        payload: { method, action: fault.action, fault: fault.id },
      }

      switch (fault.action) {
        case "throw":
          await record(note).catch(() => undefined)
          throw new InjectedStoreError(method)
        case "throw-after": {
          await original.apply(this, args)
          await record(note).catch(() => undefined)
          throw new InjectedStoreError(method)
        }
        case "exit-before":
          return crash(note)
        case "exit-after":
          await original.apply(this, args).catch(() => undefined)
          return crash(note)
        case "delay":
          await record(note).catch(() => undefined)
          await new Promise((resolve) => setTimeout(resolve, fault.delayMs ?? 0))
          return original.apply(this, args)
        case "hang":
          await record(note).catch(() => undefined)
          return new Promise(() => undefined)
      }
    }
  }
}
