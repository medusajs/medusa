import {
  claimSql,
  msInterval,
} from "@medusajs/framework/utils/distributed-dispatcher"

const TABLE = "event_bus_message"
// Matches the partial indexes, which DML scopes to rows not soft-deleted.
const PENDING = `status = 'pending' AND deleted_at IS NULL`
const DEAD = `status = 'dead' AND deleted_at IS NULL`
const GROUPED = `status = 'grouped' AND deleted_at IS NULL`
const as = (alias: string, condition: string) =>
  condition.replace(/(status|deleted_at)/g, `${alias}.$1`)

export const DEAD_LETTER_RETENTION_DAYS = 30
export const PURGE_BATCH_SIZE = 1000

export type MessageRow = {
  id: string
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  max_attempts: number
  backoff: unknown
  attempts: number
  deliveries: number
  completed_subscriber_ids: string[] | null
}

export type DeadLetterRow = MessageRow & {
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
        dedup_id, event_group_id, status, available_at, delay_ms)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff,
              m.priority, m.dedup_id, m.event_group_id, m.status,
              now() + ${msInterval("m.wait_ms")},
              m.delay_ms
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
         wait_ms bigint,
         delay_ms integer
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
  where: `${PENDING}
           AND available_at <= now()`,
  orderBy: "priority, available_at, id",
  limit: "$3",
  returning:
    "id, event_name, data, metadata, max_attempts, backoff, attempts, deliveries, completed_subscriber_ids",
})

export const NEXT_DUE_AT = `SELECT min(available_at) AS at FROM ${TABLE}
       WHERE ${PENDING}`

export type QueueStatsRow = {
  event_name: string
  status: "pending" | "dead"
  count: number
  lag_ms: number | null
}

/**
 * Rows per event and status, and how long the oldest due pending row of each
 * event has waited. A row whose lease is running is not due.
 */
export const QUEUE_STATS = `SELECT event_name, status, count(*)::int AS count,
         (extract(epoch FROM now() - min(available_at)
           FILTER (WHERE status = 'pending' AND available_at <= now()))
           * 1000)::float8 AS lag_ms
       FROM ${TABLE}
       WHERE status IN ('pending', 'dead') AND deleted_at IS NULL
       GROUP BY event_name, status`

/**
 * $1: id, $2: owner.
 */
export const DELETE_DELIVERED = `DELETE FROM ${TABLE}
       WHERE id = $1 AND owner = $2`

/**
 * $1: id, $2: owner, $3: completed subscriber ids (JSON), $4: whether the row
 * is dead, $5: retry delay in milliseconds, $6: last error. A dead row keeps
 * the time it died in `available_at`.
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

export const PURGE_DEAD = `DELETE FROM ${TABLE}
       WHERE id IN (
         SELECT id FROM ${TABLE}
         WHERE ${DEAD}
           AND available_at < now() - interval '${DEAD_LETTER_RETENTION_DAYS} days'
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
 * subscriber, or their dedup id is already pending. A released row is due
 * after its `delay_ms`, counted from now. Returns how many were made pending.
 */
export const RELEASE_GROUP = `WITH released AS (
         UPDATE ${TABLE} t
         SET status = 'pending',
             metadata = r.metadata,
             available_at = now() + ${msInterval("COALESCE(t.delay_ms, 0)")},
             delay_ms = NULL,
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

/**
 * $1: a JSON array of rows imported from another queue, made pending as they
 * are. A row whose id is already stored, or whose dedup id is pending, is
 * skipped. Returns the ids inserted.
 */
export const IMPORT_MESSAGES = `INSERT INTO ${TABLE}
       (id, event_name, data, metadata, max_attempts, backoff, priority,
        dedup_id, attempts, completed_subscriber_ids, status, available_at)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff,
              m.priority, m.dedup_id, m.attempts, m.completed_subscriber_ids,
              'pending', COALESCE(m.available_at, now())
       FROM jsonb_to_recordset($1::jsonb) AS m(
         id text,
         event_name text,
         data jsonb,
         metadata jsonb,
         max_attempts integer,
         backoff jsonb,
         priority integer,
         dedup_id text,
         attempts integer,
         completed_subscriber_ids jsonb,
         available_at timestamptz
       )
       ON CONFLICT DO NOTHING
       RETURNING id`
