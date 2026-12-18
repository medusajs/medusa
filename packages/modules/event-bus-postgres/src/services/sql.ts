import {
  claimSql,
  msInterval,
} from "@medusajs/framework/utils/distributed-dispatcher"

const TABLE = "event_bus_message"
// Matches the partial indexes, which DML scopes to rows not soft-deleted.
const PENDING = `status = 'pending' AND deleted_at IS NULL`
const DEAD = `status = 'dead' AND deleted_at IS NULL`
const GROUPED = `status = 'grouped' AND deleted_at IS NULL`
const WAITING = `status = 'waiting' AND deleted_at IS NULL`
// Pending or waiting: the rows that hold their dedup id.
const QUEUED = `status IN ('pending', 'waiting') AND deleted_at IS NULL`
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
  ordering_key: string | null
}

export type DeadLetterRow = MessageRow & {
  last_error: string | null
  available_at: Date
}

/**
 * The last position taken in the key's queue, or 0 when the key has no
 * pending or waiting row. Positions are only compared within a key, so they
 * start over once it drains. Read under the key's lock.
 */
const lastPosition = (key: string) => `GREATEST(
         (SELECT h.ordering_seq FROM ${TABLE} h
          WHERE ${as("h", PENDING)} AND h.ordering_key = ${key}),
         (SELECT max(w.ordering_seq) FROM ${TABLE} w
          WHERE ${as("w", WAITING)} AND w.ordering_key = ${key}),
         0)`

/**
 * Takes the transaction-scoped locks of the ordering keys in $1, in one order,
 * so two transactions that lock several keys can't deadlock. Every statement
 * that adds a key's rows or removes its head runs under it: a statement's
 * snapshot is taken before it could wait for the lock, so the lock is taken
 * by a statement of its own, before them.
 */
export const LOCK_ORDERING_KEYS = `SELECT count(pg_advisory_xact_lock(hashtext('${TABLE}'), h))
       FROM (
         SELECT DISTINCT hashtext(k) AS h FROM unnest($1::text[]) AS k
         ORDER BY h
       ) keys`

/**
 * $1: ordering keys. Makes the first waiting row of each key that has no
 * pending row its head. Run under the keys' lock.
 */
export const PROMOTE_HEADS = `UPDATE ${TABLE}
       SET status = 'pending',
           updated_at = now()
       WHERE id IN (
         SELECT (
           SELECT w.id FROM ${TABLE} w
           WHERE ${as("w", WAITING)} AND w.ordering_key = k.key
           ORDER BY w.ordering_seq
           LIMIT 1
         )
         FROM unnest($1::text[]) AS k(key)
         WHERE NOT EXISTS (
           SELECT 1 FROM ${TABLE} h
           WHERE ${as("h", PENDING)} AND h.ordering_key = k.key
         )
       )`

/**
 * Keys with waiting rows but no head, which no statement of this provider
 * leaves behind. Found in case one was, for example by a manual delete.
 */
export const STRANDED_KEYS = `SELECT DISTINCT w.ordering_key AS key FROM ${TABLE} w
       WHERE ${as("w", WAITING)}
         AND NOT EXISTS (
           SELECT 1 FROM ${TABLE} h
           WHERE ${as("h", PENDING)} AND h.ordering_key = w.ordering_key
         )
       LIMIT ${PURGE_BATCH_SIZE}`

/**
 * $1: a JSON array of rows to insert, `ord` being each one's place in it. A
 * row is due `wait_ms` from now, or, if grouped, expires then. A pending row
 * with an ordering key waits at the end of its key's queue instead, for
 * `PROMOTE_HEADS` to make it pending; the statement runs under the keys'
 * lock. A row whose `dedup_id` is already pending or waiting is dropped,
 * including a repeat within the same array.
 */
export const INSERT_MESSAGES = `INSERT INTO ${TABLE}
       (id, event_name, data, metadata, max_attempts, backoff, priority,
        dedup_id, event_group_id, ordering_key, ordering_seq, status,
        available_at, delay_ms)
       SELECT m.id, m.event_name, m.data, m.metadata, m.max_attempts, m.backoff,
              m.priority, m.dedup_id, m.event_group_id, m.ordering_key,
              CASE WHEN m.status = 'pending' AND m.ordering_key IS NOT NULL
                THEN ${lastPosition("m.ordering_key")} + row_number() OVER (
                  PARTITION BY m.ordering_key, m.status ORDER BY m.ord
                )
              END,
              CASE WHEN m.status = 'pending' AND m.ordering_key IS NOT NULL
                THEN 'waiting' ELSE m.status
              END,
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
         ordering_key text,
         status text,
         wait_ms bigint,
         delay_ms integer,
         ord integer
       )
       ON CONFLICT (dedup_id) WHERE ${QUEUED} DO NOTHING`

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
    "id, event_name, data, metadata, max_attempts, backoff, attempts, deliveries, completed_subscriber_ids, ordering_key",
})

export const NEXT_DUE_AT = `SELECT min(available_at) AS at FROM ${TABLE}
       WHERE ${PENDING}`

export type QueueStatsRow = {
  event_name: string
  status: "pending" | "waiting" | "dead"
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
       WHERE status IN ('pending', 'waiting', 'dead') AND deleted_at IS NULL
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
 * $1: ids. The ordering keys of those that are dead letters.
 */
export const DEAD_ORDERING_KEYS = `SELECT DISTINCT ordering_key AS key FROM ${TABLE}
       WHERE id = ANY($1::text[]) AND ${DEAD} AND ordering_key IS NOT NULL`

/**
 * $1: ids. Completed subscribers are kept, so only the failed ones run again.
 * A dead letter whose dedup id is already pending or waiting stays dead, and
 * of several with one dedup id only the oldest is retried. One with an
 * ordering key goes to the end of its key's queue, in id order; the statement
 * runs under the keys' lock.
 */
export const RETRY_DEAD = `UPDATE ${TABLE} t
       SET status = CASE WHEN t.ordering_key IS NULL
                      THEN 'pending' ELSE 'waiting' END,
           ordering_seq = CASE WHEN t.ordering_key IS NULL THEN NULL
                            ELSE ${lastPosition("t.ordering_key")} + r.position END,
           attempts = 0,
           deliveries = 0,
           owner = NULL,
           available_at = now(),
           last_error = NULL,
           updated_at = now()
       FROM (
         SELECT retried.id, row_number() OVER (
                  PARTITION BY retried.ordering_key ORDER BY retried.id
                ) AS position
         FROM (
           SELECT DISTINCT ON (coalesce(d.dedup_id, d.id)) d.id, d.ordering_key
           FROM ${TABLE} d
           WHERE d.id = ANY($1::text[]) AND ${as("d", DEAD)}
             AND NOT EXISTS (
               SELECT 1 FROM ${TABLE} p
               WHERE p.dedup_id = d.dedup_id AND ${as("p", QUEUED)}
             )
           ORDER BY coalesce(d.dedup_id, d.id), d.available_at, d.id
         ) retried
       ) r
       WHERE t.id = r.id
       RETURNING t.id`

export type GroupedRow = {
  id: string
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  dedup_id: string | null
  ordering_key: string | null
}

/**
 * $1: event group id. In emit order, which ids follow.
 */
export const SELECT_GROUP = `SELECT id, event_name, data, metadata, dedup_id,
              ordering_key
       FROM ${TABLE}
       WHERE ${GROUPED} AND event_group_id = $1
       ORDER BY id`

/**
 * $1: a JSON array of `{ id, metadata }` to make pending, in emit order, $2:
 * every id read from the group. Of those, the ones not made pending are
 * deleted: they had no subscriber, or their dedup id is already pending or
 * waiting. A released row is due after its `delay_ms`, counted from now. One
 * with an ordering key goes to the end of its key's queue instead; the
 * statement runs under the keys' lock. Returns how many were released.
 */
export const RELEASE_GROUP = `WITH released AS (
         UPDATE ${TABLE} t
         SET status = CASE WHEN t.ordering_key IS NULL
                        THEN 'pending' ELSE 'waiting' END,
             ordering_seq = CASE WHEN t.ordering_key IS NULL THEN NULL
                              ELSE ${lastPosition("t.ordering_key")} + r.position END,
             metadata = r.metadata,
             available_at = now() + ${msInterval("COALESCE(t.delay_ms, 0)")},
             delay_ms = NULL,
             updated_at = now()
         FROM (
           SELECT j.id, j.metadata, row_number() OVER (
                    PARTITION BY g.ordering_key ORDER BY j.ord
                  ) AS position
           FROM jsonb_to_recordset($1::jsonb) AS j(id text, metadata jsonb, ord integer)
           JOIN ${TABLE} g ON g.id = j.id
         ) r
         WHERE t.id = r.id AND ${as("t", GROUPED)}
           AND NOT EXISTS (
             SELECT 1 FROM ${TABLE} p
             WHERE p.dedup_id = t.dedup_id AND ${as("p", QUEUED)}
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
 * are. A row whose id is already stored, or whose dedup id is pending or
 * waiting, is skipped. Returns the ids inserted.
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
