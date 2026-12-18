import {
  claimSql,
  msInterval,
} from "@medusajs/framework/utils/distributed-dispatcher"

const TABLE = "event_bus_message"
// Matches the partial index, which DML scopes to rows not soft-deleted.
const PENDING = `status = 'pending' AND deleted_at IS NULL`
const DEAD = `status = 'dead' AND deleted_at IS NULL`
const GROUPED = `status = 'grouped' AND deleted_at IS NULL`
const as = (alias: string, condition: string) =>
  condition.replace(/(status|deleted_at)/g, `${alias}.$1`)

export const PURGE_BATCH_SIZE = 1000

// The order rows are claimed in, and the columns a claim returns.
const CLAIM_ORDER = "priority, available_at, id"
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
 * $1: a JSON array of rows to insert. A row is due `wait_ms` from now, or, if
 * grouped, expires then. A pending row whose `dedup_id` is already pending is
 * dropped, including a repeat within the same array.
 */
export const INSERT_MESSAGES = `INSERT INTO ${TABLE}
       (id, event_name, data, metadata, max_attempts, backoff, priority,
        dedup_id, event_group_id, status, available_at)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff,
              m.priority, m.dedup_id, m.event_group_id, m.status,
              now() + ${msInterval("m.wait_ms")}
       FROM jsonb_to_recordset($1::jsonb) AS m(
         id text,
         event_name text,
         data jsonb,
         metadata jsonb,
         max_attempts integer,
         backoff jsonb,
         priority integer,
         dedup_id text,
         event_group_id text,
         status text,
         wait_ms bigint
       )
       ON CONFLICT (dedup_id) WHERE ${PENDING} DO NOTHING`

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
 * A dead letter whose dedup id is already pending stays dead, and of several
 * with one dedup id only the oldest is retried.
 */
export const RETRY_DEAD = `UPDATE ${TABLE}
       SET status = 'pending',
           attempts = 0,
           deliveries = 0,
           owner = NULL,
           available_at = now(),
           last_error = NULL,
           updated_at = now()
       WHERE id IN (
         SELECT DISTINCT ON (coalesce(d.dedup_id, d.id)) d.id
         FROM ${TABLE} d
         WHERE d.id = ANY($1::text[]) AND ${as("d", DEAD)}
           AND NOT EXISTS (
             SELECT 1 FROM ${TABLE} p
             WHERE p.dedup_id = d.dedup_id AND ${as("p", PENDING)}
           )
         ORDER BY coalesce(d.dedup_id, d.id), d.available_at, d.id
       )
       RETURNING id`

export type GroupedRow = {
  id: string
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  dedup_id: string | null
}

/**
 * $1: event group id. In emit order, which ids follow.
 */
export const SELECT_GROUP = `SELECT id, event_name, data, metadata, dedup_id
       FROM ${TABLE}
       WHERE ${GROUPED} AND event_group_id = $1
       ORDER BY id`

/**
 * $1: a JSON array of `{ id, metadata }` to make pending, $2: every id read
 * from the group. Of those, the ones not made pending are deleted: they had no
 * subscriber, or their dedup id is already pending. Returns how many were
 * made pending.
 */
export const RELEASE_GROUP = `WITH released AS (
         UPDATE ${TABLE} t
         SET status = 'pending',
             metadata = r.metadata,
             available_at = now(),
             updated_at = now()
         FROM jsonb_to_recordset($1::jsonb) AS r(id text, metadata jsonb)
         WHERE t.id = r.id AND ${as("t", GROUPED)}
           AND NOT EXISTS (
             SELECT 1 FROM ${TABLE} p
             WHERE p.dedup_id = t.dedup_id AND ${as("p", PENDING)}
           )
         RETURNING t.id
       ),
       dropped AS (
         DELETE FROM ${TABLE}
         WHERE id = ANY($2::text[]) AND ${GROUPED}
           AND id NOT IN (SELECT id FROM released)
       )
       SELECT count(*)::int AS released FROM released`

/**
 * $1: event group id, $2: event names to clear, or null for all.
 */
export const CLEAR_GROUP = `DELETE FROM ${TABLE}
       WHERE ${GROUPED} AND event_group_id = $1
         AND ($2::text[] IS NULL OR event_name = ANY($2::text[]))`

export const PURGE_EXPIRED_GROUPS = `DELETE FROM ${TABLE}
       WHERE id IN (
         SELECT id FROM ${TABLE}
         WHERE ${GROUPED} AND available_at < now()
         LIMIT ${PURGE_BATCH_SIZE}
       )`
