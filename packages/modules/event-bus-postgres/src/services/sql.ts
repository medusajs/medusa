import {
  claimSql,
  msInterval,
} from "@medusajs/framework/utils/distributed-dispatcher"

const TABLE = "event_bus_message"
// Matches the partial index, which DML scopes to rows not soft-deleted.
const PENDING = `status = 'pending' AND deleted_at IS NULL`
const DEAD = `status = 'dead' AND deleted_at IS NULL`

export const PURGE_BATCH_SIZE = 1000

// The order rows are claimed in, and the columns a claim returns.
const CLAIM_ORDER = "available_at"
const CLAIMED_COLUMNS =
  "id, event_name, data, metadata, max_attempts, backoff, attempts, deliveries, completed_subscriber_ids"

export type MessageRow = {
  id: string
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  max_attempts: number
  backoff: unknown
  attempts: number
  deliveries: number
  completed_subscriber_ids: string[]
}

export type DeadLetterRow = Pick<
  MessageRow,
  | "id"
  | "event_name"
  | "data"
  | "metadata"
  | "attempts"
  | "completed_subscriber_ids"
> & {
  last_error: string | null
  available_at: Date
}

/**
 * $1: a JSON array of rows to insert.
 */
export const INSERT_MESSAGES = `INSERT INTO ${TABLE}
       (id, event_name, data, metadata, max_attempts, backoff, available_at)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff, now()
       FROM jsonb_to_recordset($1::jsonb) AS m(
         id text,
         event_name text,
         data jsonb,
         metadata jsonb,
         max_attempts integer,
         backoff jsonb
       )`

/**
 * $1: owner, $2: lease in milliseconds, $3: limit. A claim counts as a
 * delivery, so a row whose leases keep expiring can be told apart from one
 * whose subscribers fail.
 */
export const CLAIM_MESSAGES = claimSql({
  table: TABLE,
  owner: "$1",
  claimMs: "$2",
  ownerColumn: "owner",
  leaseColumn: "available_at",
  alsoSet: ["deliveries = deliveries + 1", "updated_at = now()"],
  where: `${PENDING} AND available_at <= now()`,
  orderBy: CLAIM_ORDER,
  limit: "$3",
  returning: CLAIMED_COLUMNS,
})

export const NEXT_DUE_AT = `SELECT min(available_at) AS at FROM ${TABLE}
       WHERE ${PENDING}`

/**
 * $1: id, $2: owner.
 */
export const DELETE_DELIVERED = `DELETE FROM ${TABLE}
       WHERE id = $1 AND owner = $2`

/**
 * $1: id of a delivered row, $2: owner, $3: lease in milliseconds. Deletes
 * the row and claims the next due one for the same slot in one round trip, so
 * a busy slot doesn't wait for the next pass's claim. `deleted` is 0 when the
 * lease was lost; `next` is the claimed row, or null. The pick skips the
 * deleted row, which its snapshot still sees, and runs once, in a
 * materialized CTE, as `claimSql` explains.
 */
export const DELETE_AND_CLAIM_NEXT = `WITH delivered AS (
         DELETE FROM ${TABLE} WHERE id = $1 AND owner = $2 RETURNING id
       ), picked AS MATERIALIZED (
         SELECT id FROM ${TABLE}
         WHERE ${PENDING} AND available_at <= now() AND id <> $1
         ORDER BY ${CLAIM_ORDER}
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       ), claimed AS (
         UPDATE ${TABLE}
         SET owner = $2,
             available_at = now() + ${msInterval("$3")},
             deliveries = deliveries + 1,
             updated_at = now()
         WHERE id IN (SELECT id FROM picked)
         RETURNING ${CLAIMED_COLUMNS}
       )
       SELECT (SELECT count(*) FROM delivered)::int AS deleted,
              (SELECT row_to_json(claimed) FROM claimed) AS next`

/**
 * $1: id, $2: owner, $3: completed subscriber ids (JSON), $4: whether the row
 * is dead, $5: retry delay in milliseconds, $6: last error.
 */
export const RECORD_FAILURE = `UPDATE ${TABLE}
       SET attempts = attempts + 1,
           completed_subscriber_ids = $3::jsonb,
           status = CASE WHEN $4::boolean THEN 'dead' ELSE 'pending' END,
           available_at = now() + CASE WHEN $4::boolean THEN interval '0' ELSE ${msInterval("$5")} END,
           owner = NULL,
           last_error = $6,
           updated_at = now()
       WHERE id = $1 AND owner = $2`

/**
 * $1: id, $2: owner, $3: last error. Leaves `attempts` alone: the row's
 * subscribers did not fail, its deliveries never finished.
 */
export const MARK_DEAD = `UPDATE ${TABLE}
       SET status = 'dead',
           available_at = now(),
           owner = NULL,
           last_error = $3,
           updated_at = now()
       WHERE id = $1 AND owner = $2`

/**
 * $1: owner. Hands back the rows a stopping dispatcher still holds, due at
 * once. The claim is not counted, so a shutdown is not taken for a crash.
 */
export const RELEASE_HELD = `UPDATE ${TABLE}
       SET owner = NULL,
           available_at = now(),
           deliveries = GREATEST(deliveries - 1, 0),
           updated_at = now()
       WHERE owner = $1 AND ${PENDING}`

/**
 * $1: retention in days.
 */
export const PURGE_DEAD = `DELETE FROM ${TABLE}
       WHERE id IN (
         SELECT id FROM ${TABLE}
         WHERE ${DEAD}
           AND available_at < now() - ($1::int * interval '1 day')
         LIMIT ${PURGE_BATCH_SIZE}
       )`

/**
 * $1: event name or null, $2: limit, $3: offset. Newest first.
 */
export const LIST_DEAD = `SELECT id, event_name, data, metadata, attempts,
              completed_subscriber_ids, last_error, available_at
       FROM ${TABLE}
       WHERE ${DEAD}
         AND ($1::text IS NULL OR event_name = $1)
       ORDER BY available_at DESC, id
       LIMIT $2 OFFSET $3`

/**
 * $1: ids. Completed subscribers are kept, so only the failed ones run again.
 */
export const RETRY_DEAD = `UPDATE ${TABLE}
       SET status = 'pending',
           attempts = 0,
           deliveries = 0,
           owner = NULL,
           available_at = now(),
           last_error = NULL,
           updated_at = now()
       WHERE id = ANY($1::text[]) AND ${DEAD}
       RETURNING id`
