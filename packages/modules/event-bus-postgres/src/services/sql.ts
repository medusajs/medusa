import {
  claimSql,
  msInterval,
} from "@medusajs/framework/utils/distributed-dispatcher"

const TABLE = "event_bus_message"
// Match the partial indexes, which DML scopes to rows not soft-deleted.
const withStatus =
  (status: string) =>
  (alias = "") => {
    const column = alias ? `${alias}.` : ""
    return `${column}status = '${status}' AND ${column}deleted_at IS NULL`
  }
const pending = withStatus("pending")
const dead = withStatus("dead")
const grouped = withStatus("grouped")
const PENDING = pending()
const DEAD = dead()
const GROUPED = grouped()
// The dedup index's predicate, which `ON CONFLICT` must name.
const DEDUP_CONFLICT = `(dedup_id) WHERE ${PENDING} AND dedup_id IS NOT NULL`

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
  completed_subscriber_ids: string[]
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
        dedup_id, event_group_id, delay_ms, status, available_at)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff,
              m.priority, m.dedup_id, m.event_group_id, m.delay_ms, m.status,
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
         delay_ms integer,
         status text,
         wait_ms bigint
       )
       ON CONFLICT ${DEDUP_CONFLICT} DO NOTHING`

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
  orderBy: "priority, available_at, id",
  limit: "$3",
  returning:
    "id, event_name, data, metadata, max_attempts, backoff, attempts, deliveries, completed_subscriber_ids",
})

export const NEXT_DUE_AT = `SELECT min(available_at) AS at FROM ${TABLE}
       WHERE ${PENDING}`

/**
 * $1: id, $2: owner.
 */
export const DELETE_DELIVERED = `DELETE FROM ${TABLE}
       WHERE id = $1 AND owner = $2`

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
         WHERE d.id = ANY($1::text[]) AND ${dead("d")}
           AND NOT EXISTS (
             SELECT 1 FROM ${TABLE} p
             WHERE p.dedup_id = d.dedup_id AND ${pending("p")}
           )
         ORDER BY coalesce(d.dedup_id, d.id), d.available_at, d.id
       )
       RETURNING id`

export type ReleasedRow = {
  id: string
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  released: boolean
}

/**
 * $1: event group id, $2: the event names with a queued subscriber, or null
 * for all, $3: `published_at`. Takes the whole group in one statement, so of
 * two releases of a group only one gets its rows. The rows to deliver are
 * inserted again as pending, under the same id and in emit order, which ids
 * follow; `ON CONFLICT` drops those whose dedup id is pending, including a
 * repeat within the group. Returns every row taken, in emit order, and whether
 * it was released.
 */
export const RELEASE_GROUP = `WITH taken AS (
         DELETE FROM ${TABLE}
         WHERE ${GROUPED} AND event_group_id = $1
         RETURNING id, event_name, data, metadata, max_attempts, backoff,
                   priority, dedup_id, event_group_id, delay_ms, created_at
       ),
       released AS (
         INSERT INTO ${TABLE}
           (id, event_name, data, metadata, max_attempts, backoff, priority,
            dedup_id, event_group_id, created_at, available_at)
         SELECT id, event_name, data,
                coalesce(metadata, '{}'::jsonb)
                  || jsonb_build_object('published_at', $3::text),
                max_attempts, backoff, priority, dedup_id, event_group_id,
                created_at, now() + ${msInterval("coalesce(delay_ms, 0)")}
         FROM taken
         WHERE $2::text[] IS NULL OR event_name = ANY($2::text[])
         ORDER BY id
         ON CONFLICT ${DEDUP_CONFLICT} DO NOTHING
         RETURNING id
       )
       SELECT t.id, t.event_name, t.data, t.metadata,
              r.id IS NOT NULL AS released
       FROM taken t
       LEFT JOIN released r ON r.id = t.id
       ORDER BY t.id`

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
