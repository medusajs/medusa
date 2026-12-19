import { MAX_BACKOFF_DOUBLINGS } from "../runtime/retry"

/**
 * A number of milliseconds, a parameter or column, as an interval.
 */
export const msInterval = (value: string) =>
  `(${value}::bigint * interval '1 millisecond')`

/**
 * The parts of a claim statement. Values are SQL text: parameters (`$n`),
 * columns or expressions.
 */
export interface ClaimSql {
  table: string
  /**
   * The alias rows are selected under, which the other parts may use.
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
 * instances can claim from one table at once.
 */
export function claimSql(claim: ClaimSql) {
  const key = claim.key ?? "id"
  const selected = claim.alias
    ? `${claim.alias}.${key} FROM ${claim.table} ${claim.alias}`
    : `${key} FROM ${claim.table}`
  const lock = claim.alias
    ? `FOR UPDATE OF ${claim.alias} SKIP LOCKED`
    : `FOR UPDATE SKIP LOCKED`
  const set = [
    `${claim.ownerColumn} = ${claim.owner}`,
    `${claim.leaseColumn} = now() + ${msInterval(claim.claimMs)}`,
    ...(claim.alsoSet ?? []),
  ].join(",\n           ")
  return `UPDATE ${claim.table}
       SET ${set}
       WHERE ${key} IN (
         SELECT ${selected}
         WHERE ${claim.where}
         ORDER BY ${claim.orderBy}
         LIMIT ${claim.limit}
         ${lock}
       )
       RETURNING ${claim.returning}`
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
