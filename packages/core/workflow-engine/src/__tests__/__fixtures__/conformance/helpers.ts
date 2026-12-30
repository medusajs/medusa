import {
  ClaimTimerOptions,
  CreateRunResult,
  IdPolicy,
  NewRun,
  NewTimer,
  Store,
} from "../../../store/store"

export interface ConformanceContext {
  store: Store
  /**
   * Empties the store. Called before every test.
   */
  reset(): Promise<void>
  /**
   * Moves the store's clock forward. A store on the database's clock sleeps.
   */
  advance(ms: number): Promise<void>
}

export interface Conformance extends ConformanceContext {
  created(
    run?: NewRun,
    policy?: IdPolicy
  ): Promise<Extract<CreateRunResult, { kind: "created" }>>
  /**
   * The store's clock, in milliseconds.
   */
  now(): Promise<number>
}

let counter = 0
export const uid = (prefix: string) => `${prefix}_${Date.now()}_${++counter}`

// How recently a worker must have heartbeated to count as alive.
export const LIVE_MS = 60_000
export const UNIQUE: IdPolicy = { unique: true, idempotent: false }
export const LEASE = { owner: "conformance", ttlMs: 30_000 }
export const CLAIM: ClaimTimerOptions = {
  claimMs: 30_000,
  mismatchGraceMs: 60_000,
}

export function newRun(overrides: Partial<NewRun> = {}): NewRun {
  return {
    id: uid("run"),
    workflowId: "conformance",
    transactionId: uid("trx"),
    status: "running",
    durability: "full",
    definitionHash: "hash",
    input: { at: new Date("2026-01-01T00:00:00.000Z"), big: BigInt(10) },
    context: { eventGroupId: "group" },
    metadata: {},
    errors: [],
    flags: {},
    idempotent: false,
    ...overrides,
  }
}

export function resumeTimer(
  run: { id: string; workflowId: string },
  overrides: Partial<NewTimer> = {}
): NewTimer {
  return {
    id: `resume:${run.id}`,
    kind: "resume",
    runId: run.id,
    workflowId: run.workflowId,
    definitionHash: "hash",
    delayMs: -1000,
    ...overrides,
  }
}

/**
 * Due timers of the given workflows, claimed by a throwaway owner.
 */
export function claimAll(store: Store, ...workflowIds: string[]) {
  return store.claimDueTimers(
    "claim-all",
    1000,
    workflowIds.map((workflowId) => ({ workflowId, hash: "hash" })),
    CLAIM
  )
}
