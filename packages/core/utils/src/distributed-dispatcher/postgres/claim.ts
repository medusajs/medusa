import { MAX_BACKOFF_DOUBLINGS } from "../runtime/retry"

/**
 * A number of milliseconds, a parameter or column, as an interval.
 */
export const msInterval = (value: string) =>
  `(${value}::bigint * interval '1 millisecond')`

/**
 * The parts of a claim statement. `table`, `alias`, `key`, `ownerColumn` and
 * `leaseColumn` are identifiers. The others are SQL text, such as parameters
 * (`$n`), columns or expressions, pasted in as is: never build them from
 * input.
 */
export interface ClaimSql {
  table: string
  /**
   * The alias rows are selected and updated under, which the other parts may
   * use.
   */
  alias?: string
  /**
   * The column that identifies a row. Defaults to `id`.
   */
  key?: string
  /** Who claims the rows. */
  owner: string
  /** How long the claim lasts, in milliseconds. */
  claimMs: string
  /** The column that holds who claimed a row. */
  ownerColumn: string
  /** The column that holds until when a row is claimed. */
  leaseColumn: string
  /**
   * Assignments made with the claim, such as `updated_at = now()`.
   */
  alsoSet?: string[]
  /** Which rows are due. */
  where: string
  orderBy: string
  limit: string
  returning: string
}

/**
 * Claims up to `limit` due rows for `owner` for `claimMs`: a row another
 * transaction has locked is skipped rather than waited for, so any number of
 * instances can claim from one table at once. The rows are picked in a
 * materialized CTE, which runs once. Picked in an `IN` subquery of the update,
 * they can be picked again: a plan may run the subquery once per row it scans,
 * and each run skips the rows already updated and locks the next ones, so one
 * claim could take many times `limit`.
 */
export function claimSql(claim: ClaimSql) {
  const table = identifier(claim.table, "table", true)
  const alias = claim.alias && identifier(claim.alias, "alias")
  const key = identifier(claim.key ?? "id", "key")
  const ownerColumn = identifier(claim.ownerColumn, "ownerColumn")
  const leaseColumn = identifier(claim.leaseColumn, "leaseColumn")
  const target = alias ? `${table} ${alias}` : table
  const targetKey = alias ? `${alias}.${key}` : key
  const lock = alias
    ? `FOR UPDATE OF ${alias} SKIP LOCKED`
    : `FOR UPDATE SKIP LOCKED`
  const set = [
    `${ownerColumn} = ${claim.owner}`,
    `${leaseColumn} = now() + ${msInterval(claim.claimMs)}`,
    ...(claim.alsoSet ?? []),
  ].join(",\n           ")
  return `WITH claim_picked AS MATERIALIZED (
         SELECT ${targetKey} FROM ${target}
         WHERE ${claim.where}
         ORDER BY ${claim.orderBy}
         LIMIT ${claim.limit}
         ${lock}
       )
       UPDATE ${target}
       SET ${set}
       WHERE ${targetKey} IN (SELECT ${key} FROM claim_picked)
       RETURNING ${claim.returning}`
}

const IDENTIFIER = /^[a-z_][a-z0-9_$]*$/i

function identifier(name: string, part: string, qualified = false) {
  const parts = qualified ? name.split(".") : [name]
  if (parts.length > 2 || !parts.every((p) => IDENTIFIER.test(p))) {
    throw new Error(`claimSql: invalid ${part} "${name}"`)
  }
  return name
}

/**
 * The delay before the next attempt, as an interval: `baseMs` doubled for
 * every earlier failed attempt, at most `maxMs`. The arguments are SQL
 * expressions. Matches `retryDelayMs`.
 */
export function backoffSql(backoff: {
  attempts: string
  baseMs: string
  maxMs: string
}) {
  return `LEAST(
             ${backoff.baseMs}::double precision * power(2, LEAST(${backoff.attempts}, ${MAX_BACKOFF_DOUBLINGS})),
             ${backoff.maxMs}::double precision
           ) * interval '1 millisecond'`
}
