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
const queued = withStatus("queued")
const dead = withStatus("dead")
const grouped = withStatus("grouped")
const delivered = withStatus("delivered")
// Pending or queued: the rows that hold their dedup id.
const live = (alias = "") => {
  const column = alias ? `${alias}.` : ""
  return `${column}status IN ('pending', 'queued') AND ${column}deleted_at IS NULL`
}
const PENDING = pending()
const QUEUED = queued()
const DEAD = dead()
const GROUPED = grouped()
const DELIVERED = delivered()
const minutesAgo = (minutes: string) =>
  `now() - ${minutes}::float8 * interval '1 minute'`
// The dedup index's predicate, which `ON CONFLICT` must name.
const DEDUP_CONFLICT = `(dedup_id) WHERE ${live()} AND dedup_id IS NOT NULL`

export const PURGE_BATCH_SIZE = 1000

// The order rows are claimed in, and the columns a claim returns.
const CLAIM_ORDER = "priority, available_at, id"
const CLAIMED_COLUMNS =
  "id, event_name, data, metadata, max_attempts, backoff, attempts, deliveries, completed_subscriber_ids, ordering_key, delete_on_delivery"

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
  ordering_key: string | null
  delete_on_delivery: boolean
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
 * The last position taken in the key's queue, or 0 when the key has no
 * pending or queued row. Positions are only compared within a key, so they
 * start over once it drains. Read under the key's lock. `key` must be
 * qualified: unqualified, it would name the subqueries' own column.
 */
const lastPosition = (key: string) => `GREATEST(
         (SELECT h.ordering_seq FROM ${TABLE} h
          WHERE ${pending("h")} AND h.ordering_key = ${key}),
         (SELECT max(w.ordering_seq) FROM ${TABLE} w
          WHERE ${queued("w")} AND w.ordering_key = ${key}),
         0)`

/**
 * $1: ordering keys. Takes their transaction-scoped locks, in one order, so
 * two transactions that lock several keys can't deadlock. Every statement
 * that adds a key's rows or removes its head runs under it. A statement's
 * snapshot is taken before it could wait for the lock, so the lock is taken
 * by a statement of its own, before them. $2: the statement timeout to
 * restore, which `LIMIT_LOCK_WAIT` returned.
 */
export const LOCK_ORDERING_KEYS = `SELECT count(pg_advisory_xact_lock(hashtext('${TABLE}'), h)),
              set_config('statement_timeout', $2, true)
       FROM (
         SELECT DISTINCT hashtext(k) AS h FROM unnest($1::text[]) AS k
         ORDER BY h
       ) keys`

/**
 * $1: ordering keys. Takes the locks that are free, without waiting, and
 * returns their keys. Blocking on others afterwards could deadlock, unless
 * there is only one key.
 */
export const TRY_LOCK_ORDERING_KEYS = `SELECT k AS key FROM unnest($1::text[]) AS k
       WHERE pg_try_advisory_xact_lock(hashtext('${TABLE}'), hashtext(k))`

/**
 * $1: ordering keys. Makes the first queued row of each key that has no
 * pending row its head. Run under the keys' lock.
 */
export const PROMOTE_HEADS = `UPDATE ${TABLE}
       SET status = 'pending',
           updated_at = now()
       WHERE id IN (
         SELECT (
           SELECT w.id FROM ${TABLE} w
           WHERE ${queued("w")} AND w.ordering_key = k.key
           ORDER BY w.ordering_seq
           LIMIT 1
         )
         FROM unnest($1::text[]) AS k(key)
         WHERE NOT EXISTS (
           SELECT 1 FROM ${TABLE} h
           WHERE ${pending("h")} AND h.ordering_key = k.key
         )
       )`

/**
 * Keys with queued rows but no head, which no statement of this provider
 * leaves behind. An instance on a version before ordering keys does, during a
 * rolling deploy: it deletes a delivered head without promoting the next row.
 * So does a manual delete.
 */
export const STRANDED_KEYS = `SELECT DISTINCT w.ordering_key AS key FROM ${TABLE} w
       WHERE ${queued("w")}
         AND NOT EXISTS (
           SELECT 1 FROM ${TABLE} h
           WHERE ${pending("h")} AND h.ordering_key = w.ordering_key
         )
       LIMIT ${PURGE_BATCH_SIZE}`

/**
 * $1: a JSON array of rows to insert, `ord` being each one's place in it. A
 * row is due `wait_ms` from now, or, if grouped, expires then. A pending row
 * with an ordering key goes to the end of its key's queue, under the keys'
 * lock: it is pending if the queue was empty and queued otherwise.
 * `PROMOTE_HEADS` must follow, for a key whose first row was dropped as a
 * duplicate. A row whose `dedup_id` is already pending or queued is
 * dropped, including a later repeat within the same array.
 */
export const INSERT_MESSAGES = `INSERT INTO ${TABLE}
       (id, event_name, data, metadata, max_attempts, backoff, priority,
        dedup_id, event_group_id, ordering_key, ordering_seq, delay_ms,
        delete_on_delivery, status, available_at)
       SELECT q.id, q.event_name, q.data, q.metadata, q.max_attempts, q.backoff,
              q.priority, q.dedup_id, q.event_group_id, q.ordering_key,
              q.position, q.delay_ms, q.delete_on_delivery,
              CASE WHEN q.position > 1 THEN 'queued' ELSE q.status END,
              now() + ${msInterval("q.wait_ms")}
       FROM (
         SELECT m.*,
                CASE WHEN m.status = 'pending' AND m.ordering_key IS NOT NULL
                  THEN ${lastPosition("m.ordering_key")} + row_number() OVER (
                    PARTITION BY m.ordering_key, m.status ORDER BY m.ord
                  )
                END AS position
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
           delay_ms integer,
           delete_on_delivery boolean,
           status text,
           wait_ms bigint,
           ord integer
         )
       ) q
       ORDER BY q.ord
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
  orderBy: CLAIM_ORDER,
  limit: "$3",
  returning: CLAIMED_COLUMNS,
})

export const NEXT_DUE_AT = `SELECT min(available_at) AS at FROM ${TABLE}
       WHERE ${PENDING}`

export type QueueStatsRow = {
  event_name: string
  count: number
  lag_ms?: number | null
}

/**
 * Pending rows per event, and how long the oldest due one of each has
 * waited. A row whose lease is running is not due.
 */
export const PENDING_STATS = `SELECT event_name, count(*)::int AS count,
         (extract(epoch FROM now() - min(available_at)
           FILTER (WHERE available_at <= now())) * 1000)::float8 AS lag_ms
       FROM ${TABLE}
       WHERE ${PENDING}
       GROUP BY event_name`

/**
 * Taken for a sample's transaction: one instance samples at a time, and the
 * others skip their turn.
 */
export const SAMPLE_LOCK = `SELECT pg_try_advisory_xact_lock(hashtext('event_bus_message:sample')) AS locked`

/**
 * $1: the sample's statement timeout, in milliseconds, for its transaction.
 */
export const SAMPLE_TIMEOUT = `SELECT set_config('statement_timeout', $1, true)`

/**
 * Rows queued behind their ordering key's head, per event.
 */
export const QUEUED_STATS = `SELECT event_name, count(*)::int AS count
       FROM ${TABLE}
       WHERE ${QUEUED}
       GROUP BY event_name`

/**
 * Dead letters per event, counted from the dead-letter index.
 */
export const DEAD_STATS = `SELECT event_name, count(*)::int AS count
       FROM ${TABLE}
       WHERE ${DEAD}
       GROUP BY event_name`

/**
 * $1: id, $2: owner.
 */
export const DELETE_DELIVERED = `DELETE FROM ${TABLE}
       WHERE id = $1 AND owner = $2`

// A retried dead letter starts over at 0 attempts, with the errors it died of.
const keepDelivered = (completed: string) => `UPDATE ${TABLE}
       SET status = 'delivered',
           completed_subscriber_ids = ${completed}::jsonb,
           available_at = now(),
           owner = NULL,
           subscriber_errors = CASE WHEN attempts > 0
                                 THEN subscriber_errors ELSE '[]'::jsonb END,
           updated_at = now()
       WHERE id = $1 AND owner = $2`

/**
 * $1: id, $2: owner, $3: completed subscriber ids (JSON).
 */
export const KEEP_DELIVERED = keepDelivered("$3")

/**
 * Finishes a delivered row with `finish`, and claims the next due one for the
 * same slot in one round trip, so a busy slot doesn't wait for the next pass's
 * claim. `finished` is 0 when the lease was lost; `next` is the claimed row, or
 * null. The pick skips the finished row, which its snapshot still sees as
 * pending, and runs once, in a materialized CTE, as `claimSql` explains.
 */
const andClaimNext = (finish: string) => `WITH finished AS (
         ${finish} RETURNING id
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
       SELECT (SELECT count(*) FROM finished)::int AS finished,
              (SELECT row_to_json(claimed) FROM claimed) AS next`

/**
 * $1: id of a delivered row, $2: owner, $3: lease in milliseconds.
 */
export const DELETE_AND_CLAIM_NEXT = andClaimNext(DELETE_DELIVERED)

/**
 * $1: id of a delivered row, $2: owner, $3: lease in milliseconds,
 * $4: completed subscriber ids (JSON).
 */
export const KEEP_AND_CLAIM_NEXT = andClaimNext(keepDelivered("$4"))

/**
 * $1: id, $2: owner, $3: completed subscriber ids (JSON), $4: whether the row
 * is dead, $5: retry delay in milliseconds, $6: last error, $7: the error of
 * each failed subscriber (JSON).
 */
export const RECORD_FAILURE = `UPDATE ${TABLE}
       SET attempts = attempts + 1,
           completed_subscriber_ids = $3::jsonb,
           status = CASE WHEN $4::boolean THEN 'dead' ELSE 'pending' END,
           available_at = now() + CASE WHEN $4::boolean THEN interval '0' ELSE ${msInterval("$5")} END,
           owner = NULL,
           last_error = $6,
           subscriber_errors = $7::jsonb,
           updated_at = now()
       WHERE id = $1 AND owner = $2`

/**
 * $1: id, $2: owner, $3: lease in milliseconds. Keeps a keyed head held while
 * a subscriber of it that timed out still runs.
 */
export const EXTEND_LEASE = `UPDATE ${TABLE}
       SET available_at = now() + ${msInterval("$3")},
           updated_at = now()
       WHERE id = $1 AND owner = $2 AND ${PENDING}`

/**
 * $1: the longest `LOCK_ORDERING_KEYS` may wait for all of its locks, in
 * milliseconds. A statement timeout, since `lock_timeout` starts over for
 * every lock.
 */
export const LIMIT_LOCK_WAIT = `SELECT current_setting('statement_timeout') AS previous,
              set_config('statement_timeout', $1, true)`

/**
 * $1: id, $2: owner, $3: last error. Leaves `attempts` alone: the row's
 * subscribers did not fail, its deliveries never finished.
 */
export const MARK_DEAD = `UPDATE ${TABLE}
       SET status = 'dead',
           available_at = now(),
           owner = NULL,
           last_error = $3,
           subscriber_errors = '[]'::jsonb,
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
         FOR UPDATE SKIP LOCKED
       )`

/**
 * $1: retention in minutes.
 */
export const PURGE_DELIVERED = `DELETE FROM ${TABLE}
       WHERE id IN (
         SELECT id FROM ${TABLE}
         WHERE ${DELIVERED}
           AND available_at < ${minutesAgo("$1")}
         LIMIT ${PURGE_BATCH_SIZE}
         FOR UPDATE SKIP LOCKED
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
 * $1: ids, $2: the ordering keys locked for the retry, or null. Completed
 * subscribers are kept, so only the failed ones run again, and so are the last
 * errors, until the next attempt. A dead letter whose dedup id is already
 * pending or queued stays dead, and of several
 * with one dedup id only the oldest is retried. With $2 null, only dead
 * letters without an ordering key are retried; otherwise only those with a
 * key in $2, each going to the end of its key's queue, in id order.
 */
export const RETRY_DEAD = `UPDATE ${TABLE} t
       SET status = CASE WHEN t.ordering_key IS NULL
                      THEN 'pending' ELSE 'queued' END,
           ordering_seq = CASE WHEN t.ordering_key IS NULL THEN NULL
                            ELSE ${lastPosition("t.ordering_key")} + r.position END,
           attempts = 0,
           deliveries = 0,
           owner = NULL,
           available_at = now(),
           updated_at = now()
       FROM (
         SELECT retried.id, row_number() OVER (
                  PARTITION BY retried.ordering_key ORDER BY retried.id
                ) AS position
         FROM (
           SELECT DISTINCT ON (coalesce(d.dedup_id, d.id)) d.id, d.ordering_key
           FROM ${TABLE} d
           WHERE d.id = ANY($1::text[]) AND ${dead("d")}
             AND CASE WHEN $2::text[] IS NULL THEN d.ordering_key IS NULL
                      ELSE d.ordering_key = ANY($2::text[]) END
             AND NOT EXISTS (
               SELECT 1 FROM ${TABLE} p
               WHERE p.dedup_id = d.dedup_id AND ${live("p")}
             )
           ORDER BY coalesce(d.dedup_id, d.id), d.available_at, d.id
         ) retried
       ) r
       WHERE t.id = r.id
       RETURNING t.id`

export type ReleasedRow = {
  // Null on the one row returned when nothing was taken.
  id: string | null
  event_name: string
  data: unknown
  metadata: Record<string, unknown> | null
  released: boolean
  // The ordering keys of the group's rows this release left grouped.
  keys_left: string[] | null
}

/**
 * $1: event group id, $2: the event names with a queued subscriber, or null
 * for all, $3: `published_at`, $4: the ordering keys locked for the release.
 * Takes the group's unexpired rows without an ordering key or with one in $4,
 * in one statement, so of two releases of a group only one gets each row.
 * The rows to deliver are inserted again as pending, under the same id and in
 * emit order, which ids follow; `ON CONFLICT` drops those whose dedup id is
 * pending or queued, including a repeat within the group. A row with an
 * ordering key goes to the end of its key's queue, as in `INSERT_MESSAGES`.
 * Returns every row taken, in emit order, and whether it was
 * released, each with the keys of the rows left grouped (a single row with a
 * null id when nothing was taken), which a release under their lock takes.
 */
export const RELEASE_GROUP = `WITH taken AS (
         DELETE FROM ${TABLE}
         WHERE ${GROUPED} AND event_group_id = $1 AND available_at >= now()
           AND (ordering_key IS NULL OR ordering_key = ANY($4::text[]))
         RETURNING id, event_name, data, metadata, max_attempts, backoff,
                   priority, dedup_id, event_group_id, ordering_key, delay_ms,
                   delete_on_delivery, created_at
       ),
       released AS (
         INSERT INTO ${TABLE}
           (id, event_name, data, metadata, max_attempts, backoff, priority,
            dedup_id, event_group_id, ordering_key, ordering_seq,
            delete_on_delivery, status, created_at, available_at)
         SELECT tk.id, tk.event_name, tk.data,
                coalesce(tk.metadata, '{}'::jsonb)
                  || jsonb_build_object('published_at', $3::text),
                tk.max_attempts, tk.backoff, tk.priority, tk.dedup_id,
                tk.event_group_id, tk.ordering_key, tk.position,
                tk.delete_on_delivery,
                CASE WHEN tk.position > 1 THEN 'queued' ELSE 'pending' END,
                tk.created_at,
                now() + ${msInterval("coalesce(tk.delay_ms, 0)")}
         FROM (
           SELECT k.*,
                  CASE WHEN k.ordering_key IS NOT NULL
                    THEN ${lastPosition("k.ordering_key")} + row_number() OVER (
                      PARTITION BY k.ordering_key ORDER BY k.id
                    )
                  END AS position
           FROM taken k
           WHERE $2::text[] IS NULL OR k.event_name = ANY($2::text[])
         ) tk
         ORDER BY tk.id
         ON CONFLICT ${DEDUP_CONFLICT} DO NOTHING
         RETURNING id
       )
       SELECT t.id, t.event_name, t.data, t.metadata,
              r.id IS NOT NULL AS released, l.keys AS keys_left
       FROM (
         -- The statement's snapshot still holds the rows taken: those of
         -- other keys are the ones left.
         SELECT array_agg(DISTINCT g.ordering_key) AS keys
         FROM ${TABLE} g
         WHERE ${grouped("g")} AND g.event_group_id = $1
           AND g.available_at >= now() AND g.ordering_key IS NOT NULL
           AND NOT g.ordering_key = ANY($4::text[])
       ) l
       LEFT JOIN taken t ON true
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
         FOR UPDATE SKIP LOCKED
       )`

// Rows that failed on a version without `subscriber_errors` only have
// `last_error`: a line `<subscriber id>: <message>` for each failed subscriber.
const LEGACY = `subscriber_errors = '[]'::jsonb`
const LEGACY_SUBSCRIBER = `substring(last_error FROM '^([^[:space:]]+): ')`

/**
 * $1 to $7: ids, names, subscriber ids, then the time the event failed or was
 * delivered: later than, from, earlier than and up to. Each is null when it
 * doesn't filter.
 */
const finishedFilters = (status: string, hasSubscriber: string) => `${status}
         AND ($1::text[] IS NULL OR id = ANY($1::text[]))
         AND ($2::text[] IS NULL OR event_name = ANY($2::text[]))
         AND ($3::text[] IS NULL OR ${hasSubscriber})
         AND ($4::timestamptz IS NULL OR available_at > $4::timestamptz)
         AND ($5::timestamptz IS NULL OR available_at >= $5::timestamptz)
         AND ($6::timestamptz IS NULL OR available_at < $6::timestamptz)
         AND ($7::timestamptz IS NULL OR available_at <= $7::timestamptz)`

const FAILED_FILTERS = finishedFilters(
  DEAD,
  `EXISTS (
           SELECT 1 FROM jsonb_array_elements(subscriber_errors) AS e
           WHERE e->>'subscriber_id' = ANY($3::text[])
         ) OR (${LEGACY} AND EXISTS (
           SELECT 1 FROM unnest($3::text[]) AS s
           WHERE strpos(chr(10) || last_error, chr(10) || s || ': ') > 0
         ))`
)

/**
 * The filters, then $8: retention in minutes. An expired event can wait for its
 * purge for hours in idle mode.
 */
const DELIVERED_FILTERS = finishedFilters(
  `${DELIVERED} AND available_at >= ${minutesAgo("$8")}`,
  `EXISTS (
           SELECT 1 FROM jsonb_array_elements_text(completed_subscriber_ids) AS s
           WHERE s = ANY($3::text[])
         )`
)

const FINISHED_COLUMNS = `id, event_name, attempts, max_attempts, ordering_key,
              completed_subscriber_ids, subscriber_errors, last_error,
              created_at, available_at`

export type FinishedRow = Pick<
  MessageRow,
  | "id"
  | "event_name"
  | "attempts"
  | "max_attempts"
  | "ordering_key"
  | "completed_subscriber_ids"
> & {
  subscriber_errors: {
    subscriber_id: string | null
    message: string
    stack: string | null
  }[]
  last_error: string | null
  created_at: Date
  available_at: Date
}

/**
 * The filters, then $8: limit, $9: offset. Without the payload, which can be
 * large.
 */
export const listFailedSql = (
  order: "ASC" | "DESC"
) => `SELECT ${FINISHED_COLUMNS}
       FROM ${TABLE}
       WHERE ${FAILED_FILTERS}
       ORDER BY available_at ${order}, id
       LIMIT $8 OFFSET $9`

export const COUNT_FAILED = `SELECT count(*)::int AS count FROM ${TABLE}
       WHERE ${FAILED_FILTERS}`

/**
 * $1: id.
 */
export const GET_FAILED = `SELECT ${FINISHED_COLUMNS}, data, metadata
       FROM ${TABLE}
       WHERE id = $1 AND ${DEAD}`

/**
 * The filters, then $9: limit, $10: offset.
 */
export const listDeliveredSql = (
  order: "ASC" | "DESC"
) => `SELECT ${FINISHED_COLUMNS}
       FROM ${TABLE}
       WHERE ${DELIVERED_FILTERS}
       ORDER BY available_at ${order}, id
       LIMIT $9 OFFSET $10`

export const COUNT_DELIVERED = `SELECT count(*)::int AS count FROM ${TABLE}
       WHERE ${DELIVERED_FILTERS}`

/**
 * $1: id, $2: retention in minutes.
 */
export const GET_DELIVERED = `SELECT ${FINISHED_COLUMNS}, data, metadata
       FROM ${TABLE}
       WHERE id = $1 AND ${DELIVERED}
         AND available_at >= ${minutesAgo("$2")}`

/**
 * One failed subscriber of an event counts once, whatever its attempts. Of a
 * row without `subscriber_errors`, only the first one counts, and not one with
 * a generated id.
 */
export const COUNT_FAILED_BY_SUBSCRIBER = `SELECT f.id, count(*)::int AS count
       FROM (
         SELECT e->>'subscriber_id' AS id
         FROM ${TABLE}, jsonb_array_elements(subscriber_errors) AS e
         WHERE ${DEAD}
         UNION ALL
         SELECT ${LEGACY_SUBSCRIBER} FROM ${TABLE}
         WHERE ${DEAD} AND ${LEGACY}
           AND ${LEGACY_SUBSCRIBER} !~ '-[0-9A-HJKMNP-TV-Z]{26}$'
       ) f
       WHERE f.id IS NOT NULL
       GROUP BY 1`

export type RetryCandidateRow = Pick<
  MessageRow,
  "id" | "event_name" | "completed_subscriber_ids"
> & {
  failed_subscriber_ids: (string | null)[]
  // Only when the row has no `subscriber_errors`.
  legacy_error: string | null
}

/**
 * The filters, then $8: only ids after this one, $9: limit. What tells whether
 * a retry has a subscriber to run, in id order.
 */
export const RETRY_CANDIDATES = `SELECT id, event_name, completed_subscriber_ids,
              jsonb_path_query_array(subscriber_errors, '$[*].subscriber_id')
                AS failed_subscriber_ids,
              CASE WHEN ${LEGACY} THEN last_error END AS legacy_error
       FROM ${TABLE}
       WHERE ${FAILED_FILTERS}
         AND ($8::text IS NULL OR id > $8)
       ORDER BY id
       LIMIT $9`

export const NOW = `SELECT now()::text AS now`

/**
 * $1: ids.
 */
export const DISCARD_FAILED = `DELETE FROM ${TABLE}
       WHERE id = ANY($1::text[]) AND ${DEAD}
       RETURNING id`

/**
 * Every stored event left to deliver, with its state. A row whose lease
 * expired is due again. An expired group's rows only wait to be purged. One
 * branch per status: each has partial indexes, and no index covers several, so
 * an `IN` would scan the delivered rows too.
 */
const UNDELIVERED = [PENDING, QUEUED, `${GROUPED} AND available_at >= now()`]
  .map(
    (where) => `SELECT id, event_name, attempts, max_attempts, ordering_key,
              ordering_seq, created_at, available_at,
              CASE
                WHEN status = 'grouped' THEN 'held'
                WHEN status = 'queued' THEN 'blocked'
                WHEN available_at <= now() THEN 'ready'
                WHEN owner IS NOT NULL THEN 'delivering'
                WHEN attempts > 0 THEN 'retrying'
                ELSE 'scheduled'
              END AS state
       FROM ${TABLE}
       WHERE ${where}`
  )
  .join("\n       UNION ALL\n       ")

/**
 * $1: event names, $2: states, $3: ordering keys. Each is null when it doesn't
 * filter.
 */
const QUEUED_FILTERS = `($1::text[] IS NULL OR event_name = ANY($1::text[]))
         AND ($2::text[] IS NULL OR state = ANY($2::text[]))
         AND ($3::text[] IS NULL OR ordering_key = ANY($3::text[]))`

export type QueuedRow = {
  id: string
  event_name: string
  state: "delivering" | "ready" | "retrying" | "scheduled" | "blocked" | "held"
  attempts: number
  max_attempts: number
  ordering_key: string | null
  created_at: Date
  available_at: Date
}

/**
 * The filters, then $4: limit, $5: offset. Those closest to delivery first. A
 * blocked event's `available_at` says nothing about when it runs, so those are
 * in the order of their key.
 */
export const LIST_QUEUED = `SELECT id, event_name, state, attempts, max_attempts,
              ordering_key, created_at, available_at
       FROM (${UNDELIVERED}) queued
       WHERE ${QUEUED_FILTERS}
       ORDER BY array_position(
                  ARRAY['delivering', 'ready', 'retrying', 'scheduled', 'blocked', 'held'],
                  state
                ),
                CASE WHEN state <> 'blocked' THEN available_at END,
                ordering_key, ordering_seq, id
       LIMIT $4 OFFSET $5`

export const COUNT_QUEUED = `SELECT count(*)::int AS count
       FROM (${UNDELIVERED}) queued
       WHERE ${QUEUED_FILTERS}`

export type QueueSummaryRow = {
  state: QueuedRow["state"] | "failed"
  count: number
  oldest_ms: number | null
  // Failed events are counted by name.
  event_name: string | null
}

export const QUEUE_SUMMARY = `SELECT state, count(*)::int AS count,
              (extract(epoch FROM now() - min(available_at)) * 1000)::float8 AS oldest_ms,
              NULL AS event_name
       FROM (${UNDELIVERED}) queued
       GROUP BY state
       UNION ALL
       SELECT 'failed', count(*)::int, NULL, event_name
       FROM ${TABLE} WHERE ${DEAD} GROUP BY event_name`
