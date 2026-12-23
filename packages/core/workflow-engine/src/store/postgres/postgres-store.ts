import { ulid } from "ulid"
import { LeaseLostError } from "../../errors"
import { FINAL_RUN_STATUSES } from "../../runtime/transitions"
import { deserialize, serialize } from "../../serialization/serializer"
import {
  AcquireLeaseResult,
  changesRun,
  ClaimedSchedule,
  ClaimTimerOptions,
  CommitResult,
  CompletionExpectation,
  CompletionResult,
  CreateRunResult,
  DEFAULT_DEAD_OUTBOX_RETENTION_MS,
  DeadOutboxRow,
  IdPolicy,
  Lease,
  LeaseRequest,
  NewRun,
  NewTimer,
  OutboxFailure,
  OutboxFilter,
  OutboxRetryPolicy,
  OutboxRow,
  OwnedStepRef,
  OutboxDrop,
  isDropped,
  Page,
  RunChanges,
  RunFilter,
  RunRecord,
  ScheduleRecord,
  ScheduleSpec,
  StepOutcome,
  StepRecord,
  StepRetryOptions,
  Store,
  TimerRecord,
  TriggerScheduleInput,
  TriggerScheduleResult,
  WorkerInfo,
} from "../store"
import {
  backoffSql,
  claimSql,
  msInterval as ms,
  SqlClient,
} from "@medusajs/utils/distributed-dispatcher"

const FINAL = [...FINAL_RUN_STATUSES]

const RUN_COLUMNS = `
  id, workflow_id, transaction_id, status, durability, definition_hash,
  input::text AS input, context::text AS context, metadata::text AS metadata,
  result::text AS result, errors::text AS errors, flags::text AS flags,
  memo::text AS memo, parent_run_id, parent_step_id, root_run_id,
  parent_step_attempt, completes_parent_step, idempotent, retention_ms,
  cancel_requested_at, deadline_at, retain_until, created_at, updated_at,
  finished_at`

const STEP_COLUMNS = `
  run_id, step_id, status, attempt, has_output, output::text AS output,
  compensate_input::text AS compensate_input, compensate_uses_output,
  error::text AS error, skip_reason, pending_failure::text AS pending_failure,
  started_at, finished_at, owner`

/**
 * The steps of the run `runId` names, as a json array of `STEP_COLUMNS`
 * rows, with times in epoch milliseconds.
 */
const stepsJson = (runId: string) => `(
  SELECT COALESCE(json_agg(json_build_object(
    'run_id', s.run_id, 'step_id', s.step_id, 'status', s.status,
    'attempt', s.attempt, 'has_output', s.has_output,
    'output', s.output::text, 'compensate_input', s.compensate_input::text,
    'compensate_uses_output', s.compensate_uses_output,
    'error', s.error::text, 'skip_reason', s.skip_reason,
    'pending_failure', s.pending_failure::text,
    'started_at', trunc(extract(epoch FROM s.started_at) * 1000),
    'finished_at', trunc(extract(epoch FROM s.finished_at) * 1000),
    'owner', s.owner
  )), '[]'::json)
  FROM workflow_step s WHERE s.run_id = ${runId})`

const TIMER_COLUMNS = `
  id, kind, run_id, step_id, attempt, workflow_id, definition_hash, due_at,
  generation`

const SCHEDULE_COLUMNS = `
  workflow_id, cron, interval_ms, concurrency, number_of_executions,
  remaining, definition_hash, next_fire_at, last_transaction_id,
  last_seen_at`

/**
 * Inserts the timers in a jsonb array parameter. A timer that exists keeps the
 * earlier due time unless it is claimed, gets a new generation and loses its
 * claim. Due times are sent as delays and counted from the database clock,
 * which claims them, so a process clock that differs from it does not shift
 * them.
 */
const upsertTimers = (param: string, from = "", onlyEarlier = false) => `
  INSERT INTO workflow_timer (
    id, kind, run_id, step_id, attempt, workflow_id, definition_hash, due_at
  )
  SELECT t.id, t.kind, t.run_id, t.step_id, t.attempt, t.workflow_id,
         t.definition_hash, now() + ${ms("round(t.delay_ms)")}
  FROM ${
    from ? `${from} CROSS JOIN ` : ""
  }jsonb_to_recordset(${param}::jsonb) AS t(
    id text, kind text, run_id text, step_id text, attempt integer,
    workflow_id text, definition_hash text, delay_ms double precision
  )
  ${timerConflict(onlyEarlier)}`

/**
 * A timer that exists gets the earlier due time, unless it is claimed, a new
 * generation, and loses its claim.
 */
const timerConflict = (onlyEarlier = false) => `
  ON CONFLICT (id) DO UPDATE SET
    due_at = CASE
      WHEN workflow_timer.claimed_by IS NULL
        THEN LEAST(workflow_timer.due_at, excluded.due_at)
      ELSE excluded.due_at
    END,
    generation = workflow_timer.generation + 1,
    claimed_by = NULL,
    claimed_until = NULL,
    updated_at = now()
  ${onlyEarlier ? "WHERE excluded.due_at < workflow_timer.due_at" : ""}
  RETURNING generation`

/**
 * Writes a resume timer, due now, for every run `from` selects (`id`,
 * `workflow_id`, `definition_hash`).
 */
const insertResumeTimers = (from: string, conflict: string) => `
  INSERT INTO workflow_timer (
    id, kind, run_id, workflow_id, definition_hash, due_at
  )
  SELECT 'resume:' || id, 'resume', id, workflow_id, definition_hash, now()
  FROM ${from}
  ${conflict}`

const RUN_INSERT_COLUMNS = `
  id, workflow_id, transaction_id, status, durability, definition_hash, input,
  context, metadata, errors, flags, parent_run_id, parent_step_id, idempotent,
  retention_ms, cancel_requested_at, deadline_at, lease_owner, lease_token,
  lease_expires_at, root_run_id, parent_step_attempt, completes_parent_step`

// How many parameters `#runParams` gives.
const RUN_PARAMS = 23

/**
 * The values of a new run for `RUN_INSERT_COLUMNS`, from the parameters
 * `#runParams` gives, numbered from `first`.
 */
const runInsertValues = (first: number) => {
  const $ = (offset: number) => `$${first + offset}`
  return `
  ${$(0)}, ${$(1)}, ${$(2)}, ${$(3)}, ${$(4)}, ${$(5)}, ${$(6)}::text,
  ${$(7)}::text, ${$(8)}::text, ${$(9)}::text, ${$(10)}::jsonb, ${$(11)},
  ${$(12)}, ${$(13)}, ${$(14)}, ${$(15)}, now() + ${ms($(16))}, ${$(17)},
  ${$(18)},
  CASE WHEN ${$(18)}::text IS NULL THEN NULL ELSE now() + ${ms($(19))} END,
  ${$(20)}, ${$(21)}::integer, ${$(22)}::boolean`
}

/**
 * Deletes the steps and timers of the runs returned by the `runs` CTE.
 */
const deleteRunChildren = (runs: string) => `
  steps AS (
    DELETE FROM workflow_step WHERE run_id IN (SELECT id FROM ${runs})
  ), timers AS (
    DELETE FROM workflow_timer WHERE run_id IN (SELECT id FROM ${runs})
  )`

/**
 * Publishes or drops an outbox group, only if the `run` CTE matched.
 */
/**
 * Writes the outbox changes of a commit: the messages staged with it, then
 * the group it publishes or drops. A statement does not see its own inserts,
 * so messages of the published group are inserted ready, and claimed with the
 * rest of the group when the commit claims it.
 */
const settleOutbox = (p: {
  stage: string
  drop: string
  ready: string
  discard: string
  owner: string
  claimMs: string
}) => {
  const dropped = (alias: string) => `EXISTS (
    SELECT 1 FROM jsonb_to_recordset(${p.drop}::jsonb) AS d(
      step_id text, attempt integer
    )
    WHERE ${alias}.run_id IN (SELECT id FROM run)
      AND (d.step_id IS NULL OR ${alias}.step_id = d.step_id)
      AND (d.attempt IS NULL OR ${alias}.attempt = d.attempt))`
  return `
  outbox_staged AS (
    INSERT INTO workflow_outbox (
      id, group_id, run_id, step_id, attempt, status, message, claimed_by,
      claimed_until
    )
    SELECT o.id, o.group_id, o.run_id, o.step_id, o.attempt,
           CASE WHEN o.group_id = ${p.ready} THEN 'ready' ELSE 'staged' END,
           o.message,
           CASE WHEN o.group_id = ${p.ready} THEN ${p.owner}::text END,
           CASE WHEN o.group_id = ${p.ready} AND ${p.owner}::text IS NOT NULL
             THEN now() + ${ms(p.claimMs)} END
    FROM run CROSS JOIN jsonb_to_recordset(${p.stage}::jsonb) AS o(
      id text, group_id text, run_id text, step_id text, attempt integer,
      message text
    )
    WHERE o.group_id IS DISTINCT FROM ${p.discard}
    RETURNING id, group_id, run_id, step_id, attempt, message, claimed_by
  ), outbox_ready AS (
    UPDATE workflow_outbox SET
      status = 'ready',
      claimed_by = COALESCE(${p.owner}::text, claimed_by),
      claimed_until = CASE WHEN ${p.owner}::text IS NOT NULL
                        THEN now() + ${ms(p.claimMs)} ELSE claimed_until END,
      updated_at = now()
    WHERE group_id = ${p.ready} AND deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM run)
      AND (status = 'staged' OR (
        ${p.owner}::text IS NOT NULL AND status = 'ready'
        AND (claimed_until IS NULL OR claimed_until < now())
      ))
      AND NOT ${dropped("workflow_outbox")}
    RETURNING id, group_id, run_id, step_id, attempt, message, claimed_by
  ), outbox_discarded AS (
    DELETE FROM workflow_outbox
    WHERE group_id = ${p.discard} AND EXISTS (SELECT 1 FROM run)
  ), outbox_dropped AS (
    DELETE FROM workflow_outbox o WHERE ${dropped("o")}
  )`
}

/**
 * The messages a commit claimed, as a json array.
 */
const claimedOutbox = (owner: string) => `
  (SELECT COALESCE(json_agg(json_build_object(
     'id', c.id, 'group_id', c.group_id, 'run_id', c.run_id,
     'step_id', c.step_id, 'attempt', c.attempt, 'message', c.message::text
   ) ORDER BY c.id), '[]'::json)
   FROM (SELECT * FROM outbox_staged UNION ALL SELECT * FROM outbox_ready) c
   WHERE c.claimed_by = ${owner}::text) AS claimed_outbox`

/**
 * The parameters of a statement built in parts: `add` returns the
 * placeholder of the value it adds.
 */
class Params {
  readonly values: unknown[] = []
  add(value: unknown) {
    this.values.push(value)
    return `$${this.values.length}`
  }
}

const UNIQUE_VIOLATION = "23505"
const CREATE_ATTEMPTS = 3
const DELETE_BATCH = 500
// Admin lists ask for an exact total. Cap the scan so an unfiltered count
// cannot walk every retained run.
const QUERY_COUNT_CAP = 10_001
// Timers younger than this are never treated as orphans.
const ORPHAN_TIMER_GRACE_MS = 60_000

export interface PostgresStoreOptions {
  client: SqlClient
  /**
   * Renews leases and records the worker's heartbeat. Give it a connection
   * of its own so busy checkpoints cannot delay it past the lease.
   */
  heartbeatClient?: SqlClient
  /**
   * Lists runs for `queryRuns`, such as admin lists, so they do not hold
   * connections that checkpoints need.
   */
  queryClient?: SqlClient
}

/**
 * Keeps runs in Postgres. Every write that needs the run's lease is a single
 * statement conditioned on the lease token, so a process that lost its lease
 * cannot write.
 */
export class PostgresStore implements Store {
  #client: SqlClient
  #heartbeatClient: SqlClient
  #queryClient: SqlClient
  #activity = new Set<() => void>()

  constructor(options: PostgresStoreOptions) {
    const client = this.#tracked(options.client)
    this.#client = client
    this.#heartbeatClient = options.heartbeatClient
      ? this.#tracked(options.heartbeatClient)
      : client
    this.#queryClient = options.queryClient
      ? this.#tracked(options.queryClient)
      : client
  }

  #tracked(client: SqlClient): SqlClient {
    const activity = this.#activity
    return {
      query<Row = Record<string, any>>(sql: string, params?: unknown[]) {
        for (const listener of activity) {
          listener()
        }
        return client.query<Row>(sql, params)
      },
    }
  }

  onActivity(listener: () => void) {
    this.#activity.add(listener)
    return () => {
      this.#activity.delete(listener)
    }
  }

  async createRun(
    run: NewRun,
    policy: IdPolicy,
    lease?: LeaseRequest,
    timers: NewTimer[] = []
  ): Promise<CreateRunResult> {
    for (let attempt = 1; ; attempt++) {
      if (policy.unique) {
        const existing = await this.findRun(run.workflowId, run.transactionId, {
          steps: true,
        })
        if (existing && !FINAL_RUN_STATUSES.has(existing.status)) {
          return { kind: "running", run: existing }
        }
        if (existing && policy.idempotent && !existing.flags?.interrupted) {
          return { kind: "finished", run: existing }
        }
      }

      try {
        return await this.#insertRun(run, lease, timers)
      } catch (error) {
        if ((error as { code?: string })?.code !== UNIQUE_VIOLATION) {
          throw error
        }
      }

      // The active-transaction index applies whatever the policy: another
      // active run of the workflow holds the transaction id.
      const existing = await this.findRun(run.workflowId, run.transactionId, {
        steps: true,
      })
      if (existing && !FINAL_RUN_STATUSES.has(existing.status)) {
        return { kind: "running", run: existing }
      }
      if (
        existing &&
        policy.unique &&
        policy.idempotent &&
        !existing.flags?.interrupted
      ) {
        return { kind: "finished", run: existing }
      }
      // The run that won finished, and maybe was deleted, in the meantime.
      if (attempt >= CREATE_ATTEMPTS) {
        throw new Error(
          `Could not start workflow "${run.workflowId}" with transaction id "${run.transactionId}": it kept conflicting with runs that finished meanwhile`
        )
      }
    }
  }

  /**
   * The parameters of `runInsertValues`.
   */
  #runParams(
    run: NewRun,
    lease: LeaseRequest | undefined,
    token: string | null
  ) {
    return [
      run.id,
      run.workflowId,
      run.transactionId,
      run.status,
      run.durability,
      run.definitionHash,
      this.#json(run.input),
      this.#json(run.context),
      this.#json(run.metadata),
      this.#json(run.errors),
      this.#json(run.flags),
      run.parentRunId ?? null,
      run.parentStepId ?? null,
      run.idempotent,
      run.retentionMs === null || run.retentionMs === undefined
        ? null
        : String(Math.round(run.retentionMs)),
      run.cancelRequestedAt ?? null,
      run.timeoutMs ? String(Math.round(run.timeoutMs)) : null,
      lease?.owner ?? null,
      token,
      lease?.ttlMs ?? null,
      run.rootRunId ?? null,
      run.parentStepAttempt ?? null,
      !!run.completesParentStep,
    ]
  }

  async #insertRun(
    run: NewRun,
    lease: LeaseRequest | undefined,
    timers: NewTimer[]
  ): Promise<CreateRunResult> {
    const token = lease ? ulid() : null
    const { rows } = await this.#client.query(
      `WITH run AS (
       INSERT INTO workflow_run (${RUN_INSERT_COLUMNS})
       VALUES (${runInsertValues(1)})
       RETURNING ${RUN_COLUMNS}
       ), timers AS (${upsertTimers(`$${RUN_PARAMS + 1}`, "run")})
       SELECT * FROM run`,
      [...this.#runParams(run, lease, token), this.#timersJson(timers)]
    )

    return {
      kind: "created",
      run: this.#toRun(rows[0]),
      lease:
        lease && token ? { runId: run.id, owner: lease.owner, token } : null,
    }
  }

  async loadRun(runId: string, opts: { steps?: boolean } = {}) {
    const { rows } = await this.#client.query(
      `SELECT ${RUN_COLUMNS}${
        opts.steps ? `, ${stepsJson("workflow_run.id")} AS steps_json` : ""
      } FROM workflow_run
       WHERE id = $1 AND deleted_at IS NULL`,
      [runId]
    )
    const [run] = await this.#toRuns(rows, opts.steps)
    return run ?? null
  }

  async findRun(
    workflowId: string,
    transactionId: string,
    opts: { steps?: boolean } = {}
  ) {
    const { rows } = await this.#client.query(
      `SELECT ${RUN_COLUMNS}${
        opts.steps ? `, ${stepsJson("workflow_run.id")} AS steps_json` : ""
      } FROM workflow_run
       WHERE workflow_id = $1 AND transaction_id = $2 AND deleted_at IS NULL
       ORDER BY (status <> ALL($3::text[])) DESC, created_at DESC, id DESC
       LIMIT 1`,
      [workflowId, transactionId, FINAL]
    )
    const [run] = await this.#toRuns(rows, opts.steps)
    return run ?? null
  }

  async commit(lease: Lease, changes: RunChanges): Promise<CommitResult> {
    const params = new Params()
    const runId = params.add(lease.runId)
    const token = params.add(lease.token)
    const ctes: string[] = []

    if (changes.delete) {
      ctes.push(`run AS (
         DELETE FROM workflow_run WHERE id = ${runId} AND lease_token = ${token}
         RETURNING id, cancel_requested_at
       ), ${deleteRunChildren("run")}`)
    } else if (changesRun(changes)) {
      const finished = params.add(!!changes.finished)
      const releaseLease = params.add(!!changes.releaseLease)
      const memo = params.add(changes.memo ? this.#json(changes.memo) : null)
      const retainForMs = params.add(
        changes.retainForMs ? String(Math.round(changes.retainForMs)) : null
      )
      ctes.push(`run AS (
         UPDATE workflow_run SET
           status = COALESCE(${params.add(changes.status ?? null)}, status),
           result = CASE WHEN ${params.add("result" in changes)}::boolean
                      THEN ${params.add(this.#json(changes.result))}::text
                      ELSE result END,
           errors = COALESCE(${params.add(
             changes.errors ? this.#json(changes.errors) : null
           )}::text, errors),
           flags = COALESCE(${params.add(
             changes.flags ? this.#json(changes.flags) : null
           )}::jsonb, flags),
           memo = CASE
             WHEN ${memo}::text IS NULL THEN memo
             WHEN ${memo}::text = '{}' THEN memo
             WHEN memo IS NULL OR memo = '{}' THEN ${memo}::text
             ELSE left(memo, -1) || ',' || substr(${memo}::text, 2) END,
           context = COALESCE(${params.add(
             changes.context ? this.#json(changes.context) : null
           )}::text, context),
           cancel_requested_at = CASE
             WHEN ${params.add(changes.cancelRequestedAt !== undefined)}::boolean
               THEN ${params.add(changes.cancelRequestedAt ?? null)}::timestamptz
             ELSE cancel_requested_at END,
           finished_at = CASE WHEN ${finished}::boolean THEN now()
                         ELSE finished_at END,
           retain_until = CASE
             WHEN ${finished}::boolean
               AND COALESCE(NULLIF(retention_ms::bigint, 0), ${retainForMs}::bigint) IS NOT NULL
               THEN now() + (COALESCE(NULLIF(retention_ms::bigint, 0), ${retainForMs}::bigint)
                 * interval '1 millisecond')
             ELSE retain_until END,
           lease_owner = CASE WHEN ${releaseLease}::boolean THEN NULL
                         ELSE lease_owner END,
           lease_token = CASE WHEN ${releaseLease}::boolean THEN NULL
                         ELSE lease_token END,
           lease_expires_at = CASE WHEN ${releaseLease}::boolean THEN NULL
                              ELSE lease_expires_at END,
           updated_at = now()
         WHERE id = ${runId} AND lease_token = ${token}
         RETURNING id, cancel_requested_at
       )`)
    } else {
      // Only steps, timers or messages change: the run row is locked to fence
      // the write on the lease token, not written. A takeover that changes
      // the token waits for this statement, or makes it match nothing.
      ctes.push(`run AS (
         SELECT id, cancel_requested_at FROM workflow_run
         WHERE id = ${runId} AND lease_token = ${token}
         FOR SHARE
       )`)
    }

    if (!changes.delete && changes.steps?.length) {
      ctes.push(`steps AS (
         INSERT INTO workflow_step (
           run_id, step_id, status, attempt, has_output, output,
           compensate_input, compensate_uses_output, error, skip_reason,
           pending_failure, started_at, finished_at, owner
         )
         SELECT run.id, s.step_id, s.status, s.attempt, s.has_output, s.output,
                s.compensate_input, s.compensate_uses_output, s.error,
                s.skip_reason, s.pending_failure,
                to_timestamp(s.started_at / 1000.0),
                to_timestamp(s.finished_at / 1000.0), s.owner
         FROM run CROSS JOIN jsonb_to_recordset(${params.add(
           serialize(changes.steps.map((step) => this.#stepRow(step)))
         )}::jsonb) AS s(
           step_id text, status text, attempt integer, has_output boolean,
           output text, compensate_input text, compensate_uses_output boolean,
           error text, skip_reason text, pending_failure jsonb,
           started_at double precision, finished_at double precision, owner text
         )
         ON CONFLICT (run_id, step_id) DO UPDATE SET
           status = excluded.status,
           attempt = excluded.attempt,
           has_output = excluded.has_output OR ${KEEPS_STORED_OUTPUT},
           output = CASE WHEN ${KEEPS_STORED_OUTPUT}
             THEN workflow_step.output ELSE excluded.output END,
           compensate_input = CASE WHEN ${KEEPS_STORED_OUTPUT}
             THEN workflow_step.compensate_input
             ELSE excluded.compensate_input END,
           compensate_uses_output = CASE WHEN ${KEEPS_STORED_OUTPUT}
             THEN workflow_step.compensate_uses_output
             ELSE excluded.compensate_uses_output END,
           error = excluded.error,
           skip_reason = excluded.skip_reason,
           pending_failure = excluded.pending_failure,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at,
           owner = CASE
             WHEN excluded.owner IS NULL
               OR excluded.attempt > workflow_step.attempt
             THEN excluded.owner ELSE workflow_step.owner END,
           updated_at = now()
       )`)
    }

    const deleteTimers = changes.deleteTimers ?? []
    if (!changes.delete && (changes.deleteRunTimers || deleteTimers.length)) {
      ctes.push(`deleted_timers AS (
         DELETE FROM workflow_timer
         WHERE run_id IN (SELECT id FROM run)
           AND (${params.add(!!changes.deleteRunTimers)}::boolean
             OR id = ANY(${params.add(deleteTimers)}::text[]))
           AND NOT (${params.add(changes.status === "succeeded")}::boolean
             AND kind = 'resume'
             AND EXISTS (
               SELECT 1 FROM run WHERE cancel_requested_at IS NOT NULL))
       )`)
    }
    const timers = changes.timers ?? []
    if (!changes.delete && timers.length) {
      ctes.push(
        `timers AS (${upsertTimers(params.add(this.#timersJson(timers)), "run")}
       )`
      )
    }
    // A timer the change deletes or writes again is settled by that.
    const completed = changes.completeTimer
    if (
      completed &&
      !changes.delete &&
      !changes.deleteRunTimers &&
      !deleteTimers.includes(completed.id) &&
      !timers.some((timer) => timer.id === completed.id)
    ) {
      ctes.push(`completed_timer AS (
         DELETE FROM workflow_timer
         WHERE id = ${params.add(completed.id)}
           AND generation = ${params.add(completed.generation)}
           AND run_id IN (SELECT id FROM run)
       )`)
    }

    const drop = changes.outbox?.drop ?? []
    const stage = (changes.outbox?.stage ?? []).filter(
      (row) => !isDropped(row, drop)
    )
    const readyGroup = changes.outbox?.readyGroup ?? null
    const discardGroup = changes.outbox?.discardGroup ?? null
    let claimed = `'[]'::json AS claimed_outbox`
    if (stage.length || drop.length || readyGroup || discardGroup) {
      const owner = params.add(changes.outbox?.claim?.owner ?? null)
      ctes.push(
        settleOutbox({
          stage: params.add(this.#outboxJson(stage)),
          drop: params.add(this.#dropJson(drop)),
          ready: params.add(readyGroup),
          discard: params.add(discardGroup),
          owner,
          claimMs: params.add(changes.outbox?.claim?.claimMs ?? null),
        })
      )
      claimed = claimedOutbox(owner)
    }

    const parent = this.#parentCompletion(changes, params.values.length + 1)
    params.values.push(...parent.params)

    const { rows } = await this.#client.query(
      `WITH ${ctes.join(", ")}${parent.ctes}
       SELECT run.*, ${claimed}${parent.select} FROM run`,
      params.values
    )
    if (!rows.length) {
      throw new LeaseLostError(lease.runId)
    }
    return this.#commitResult(rows[0], changes)
  }

  /**
   * CTEs that complete the parent's waiting step and write its resume timer,
   * only if the `run` CTE matched. Their parameters start at `first`.
   */
  #parentCompletion(changes: RunChanges, first: number) {
    const parent = changes.completeParent
    if (!parent) {
      return { ctes: "", select: "", params: [] as unknown[] }
    }
    const { set, params } = this.#completionSet(parent.outcome, first + 2)
    const attempt = `$${first + 2 + params.length}::integer`
    return {
      ctes: `, parent_step AS (
          UPDATE workflow_step SET ${set}, owner = NULL, finished_at = now(),
            updated_at = now()
          WHERE run_id = $${first} AND step_id = $${first + 1}
            AND status = 'waiting' AND EXISTS (SELECT 1 FROM run)
            AND (${attempt} IS NULL OR attempt = ${attempt}
              OR (attempt > ${attempt} AND NOT EXISTS (
                SELECT 1 FROM workflow_run child
                WHERE child.parent_run_id = $${first}
                  AND child.parent_step_id = $${first + 1}
                  AND child.deleted_at IS NULL
                  AND child.parent_step_attempt > ${attempt})))
          RETURNING run_id, status
        ), parent_run AS (
          UPDATE workflow_run SET updated_at = now()
          WHERE id IN (SELECT run_id FROM parent_step)
          RETURNING id, workflow_id, definition_hash
        ), parent_timer AS (${insertResumeTimers("parent_run", timerConflict())}
        )`,
      select: `, (SELECT status FROM parent_step) AS parent_status,
          (SELECT generation FROM parent_timer) AS parent_generation`,
      params: [parent.runId, parent.stepId, ...params, parent.attempt ?? null],
    }
  }

  /**
   * The SET clause that records an outcome on a step, with its parameters
   * numbered from `first`.
   */
  #completionSet(outcome: StepOutcome, first: number) {
    const $ = (offset: number) => `$${first + offset}`
    if (outcome.kind === "output") {
      const same = sameJson(outcome.output, outcome.compensateInput)
      return {
        set: `status = 'succeeded', has_output = true, output = ${$(0)}::text,
             compensate_input = ${$(1)}::text,
             compensate_uses_output = ${$(2)}::boolean, error = NULL`,
        params: [
          this.#json(outcome.output),
          same ? null : this.#json(outcome.compensateInput),
          same,
        ] as unknown[],
      }
    }
    if (outcome.kind === "skip") {
      return {
        set: `status = 'skipped', skip_reason = 'condition'`,
        params: [] as unknown[],
      }
    }
    return {
      set: `status = ${$(0)}, error = ${$(1)}::text,
           pending_failure = ${$(2)}::jsonb`,
      params: [
        outcome.timedOut ? "timed_out" : "failed",
        this.#json(outcome.error),
        this.#json({ permanent: outcome.permanent }),
      ] as unknown[],
    }
  }

  async completeWaitingStep(
    runId: string,
    stepId: string,
    outcome: StepOutcome,
    timer?: NewTimer,
    expect: CompletionExpectation = {}
  ): Promise<CompletionResult> {
    const { set, params } = this.#completionSet(outcome, 4)

    const attempt = `$${params.length + 4}`
    const owner = `$${params.length + 5}`
    return this.#updateStepWithTimer(
      `UPDATE workflow_step SET ${set}, owner = NULL, finished_at = now(),
         updated_at = now()
       WHERE run_id = $1 AND step_id = $2 AND status = 'waiting'
         AND (${attempt}::integer IS NULL OR attempt = ${attempt}::integer)
         AND (${owner}::text IS NULL OR owner = ${owner}::text)
       RETURNING status`,
      [
        runId,
        stepId,
        timer ? this.#timersJson([timer]) : "[]",
        ...params,
        expect.attempt ?? null,
        expect.owner ?? null,
      ],
      runId,
      stepId
    )
  }

  async requestStepRetry(
    runId: string,
    stepId: string,
    timer?: NewTimer,
    opts: StepRetryOptions = {}
  ): Promise<CompletionResult> {
    return this.#updateStepWithTimer(
      `UPDATE workflow_step SET status = 'pending', pending_failure = NULL,
         owner = NULL, updated_at = now()
       WHERE run_id = $1 AND step_id = $2
         AND status IN ('retry_scheduled', 'waiting')
       RETURNING status`,
      [
        runId,
        stepId,
        timer ? this.#timersJson([timer]) : "[]",
        opts.deleteTimers ?? [],
      ],
      runId,
      stepId,
      "$4"
    )
  }

  /**
   * Runs a conditional step update and, only if it matched, touches the run,
   * deletes the timers in `deleteTimersParam` and writes the timer, in the
   * same statement.
   */
  async #updateStepWithTimer(
    update: string,
    params: unknown[],
    runId: string,
    stepId: string,
    deleteTimersParam?: string
  ): Promise<CompletionResult> {
    const deleteTimers = deleteTimersParam
      ? `deleted_timers AS (
           DELETE FROM workflow_timer
           WHERE run_id = $1 AND id = ANY(${deleteTimersParam}::text[])
             AND EXISTS (SELECT 1 FROM step)
         ),`
      : ""
    const { rows } = await this.#client.query(
      `WITH step AS (${update}),
       touched AS (
         UPDATE workflow_run SET updated_at = now()
         WHERE id = $1 AND EXISTS (SELECT 1 FROM step)
       ), ${deleteTimers}
       timer AS (${upsertTimers("$3", "step")})
       SELECT step.status, (SELECT generation FROM timer LIMIT 1) AS generation
       FROM step`,
      params
    )
    if (rows.length) {
      return {
        ok: true,
        status: rows[0].status,
        timerGeneration: rows[0].generation ?? undefined,
      }
    }
    return { ok: false, status: await this.#stepStatus(runId, stepId) }
  }

  async requestCancel(runId: string, timer?: NewTimer) {
    await this.#client.query(
      `WITH run AS (
         UPDATE workflow_run
         SET cancel_requested_at = COALESCE(cancel_requested_at, now()),
             updated_at = now()
         WHERE id = $1
         RETURNING id
       ), timer AS (${upsertTimers("$2", "run")})
       SELECT 1`,
      [runId, timer ? this.#timersJson([timer]) : "[]"]
    )
  }

  async requestCompensationRetry(runId: string, timer?: NewTimer) {
    const { rows } = await this.#client.query<{ ok: boolean }>(
      `WITH failed AS (
         SELECT id FROM workflow_run
         WHERE id = $1 AND status = 'failed' AND deleted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM workflow_step
             WHERE run_id = $1 AND status = 'compensation_failed'
           )
         FOR UPDATE
       ), steps AS (
         UPDATE workflow_step SET status = 'compensating', updated_at = now()
         WHERE run_id IN (SELECT id FROM failed)
           AND status = 'compensation_failed'
       ), run AS (
         UPDATE workflow_run
         SET status = 'compensating', finished_at = NULL, retain_until = NULL,
             flags = flags - 'compensationAttempts', updated_at = now()
         WHERE id IN (SELECT id FROM failed)
         RETURNING id, workflow_id, definition_hash
       ), timer AS (${upsertTimers("$2", "run")})
       SELECT EXISTS (SELECT 1 FROM run) AS ok`,
      [runId, timer ? this.#timersJson([timer]) : "[]"]
    )
    return !!rows[0]?.ok
  }

  async acquireLease(
    runId: string,
    owner: string,
    ttlMs: number,
    opts: { force?: boolean; load?: boolean } = {}
  ): Promise<AcquireLeaseResult> {
    const token = ulid()
    const { rows } = await this.#client.query<Record<string, any>>(
      `WITH acquired AS (
         UPDATE workflow_run
         SET lease_owner = $2, lease_token = $3,
             lease_expires_at = now() + ${ms("$4")}
         WHERE id = $1
           AND ($5::boolean OR lease_token IS NULL OR lease_expires_at < now())
         RETURNING ${opts.load ? `${RUN_COLUMNS}, deleted_at` : "id"}
       )
       SELECT ${
         opts.load
           ? `a.*, CASE WHEN a.id IS NULL THEN NULL
                   ELSE ${stepsJson("a.id")} END AS steps_json,
              (SELECT lease_token IS NOT NULL FROM workflow_run WHERE id = $1)
                AS took_over, `
           : ""
       }a.id IS NOT NULL AS acquired,
              EXISTS (SELECT 1 FROM workflow_run WHERE id = $1) AS found,
              now() AS now
       FROM (SELECT 1) one LEFT JOIN acquired a ON true`,
      [runId, owner, token, ttlMs, !!opts.force]
    )
    const row = rows[0]
    if (row?.acquired) {
      const lease = { runId, owner, token }
      if (!opts.load) {
        return { ok: true, lease, now: row.now }
      }
      // The statement read the steps from its snapshot. Taking over a lease
      // that was still set may have waited for the previous holder's last
      // commit, so they are read again.
      if (row.took_over) {
        delete row.steps_json
      }
      delete row.took_over
      const run = row.deleted_at ? null : (await this.#toRuns([row], true))[0]
      return { ok: true, lease, now: row.now, run }
    }
    return { ok: false, reason: row?.found ? "held" : "missing" }
  }

  async releaseLeasesOf(owner: string) {
    const { rows } = await this.#client.query<{ id: string }>(
      `UPDATE workflow_run
       SET lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
       WHERE lease_owner = $1 AND deleted_at IS NULL
       RETURNING id`,
      [owner]
    )
    return rows.map((row) => row.id)
  }

  async releaseLease(lease: Lease) {
    await this.#client.query(
      `UPDATE workflow_run
       SET lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
       WHERE id = $1 AND lease_token = $2`,
      [lease.runId, lease.token]
    )
  }

  async queryRuns(
    filter: RunFilter,
    page: Page = {}
  ): Promise<[RunRecord[], number]> {
    const params: unknown[] = []
    const where: string[] = ["deleted_at IS NULL"]
    const param = (value: unknown) => {
      params.push(value)
      return `$${params.length}`
    }
    const list = (value?: string | string[]) =>
      value === undefined ? undefined : Array.isArray(value) ? value : [value]

    if (filter.ids) {
      where.push(`id = ANY(${param(filter.ids)}::text[])`)
    }
    const workflowIds = list(filter.workflowId)
    if (workflowIds) {
      where.push(`workflow_id = ANY(${param(workflowIds)}::text[])`)
    }
    const transactionIds = list(filter.transactionId)
    if (transactionIds) {
      where.push(`transaction_id = ANY(${param(transactionIds)}::text[])`)
    }
    if (filter.status) {
      where.push(`status = ANY(${param(filter.status)}::text[])`)
    }
    if (filter.statusNot) {
      where.push(`status <> ALL(${param(filter.statusNot)}::text[])`)
    }
    if (filter.parentRunId) {
      where.push(`parent_run_id = ${param(filter.parentRunId)}`)
    }
    if (filter.q) {
      const q = param(`%${filter.q.replace(/[\\%_]/g, "\\$&")}%`)
      where.push(`(workflow_id ILIKE ${q} OR transaction_id ILIKE ${q})`)
    }
    if (filter.createdAfter) {
      where.push(`created_at >= ${param(filter.createdAfter)}`)
    }
    if (filter.createdBefore) {
      where.push(`created_at <= ${param(filter.createdBefore)}`)
    }

    const whereSql = `WHERE ${where.join(" AND ")}`
    const order = page.order === "asc" ? "ASC" : "DESC"
    const orderBy = page.orderBy === "updated_at" ? "updated_at" : "created_at"

    const countParams = [...params]
    const limit = page.limit === undefined ? "" : `LIMIT ${param(page.limit)}`
    const offset = page.offset ? `OFFSET ${param(page.offset)}` : ""

    const [{ rows }, count] = await Promise.all([
      this.#queryClient.query(
        `SELECT ${RUN_COLUMNS} FROM workflow_run ${whereSql}
         ORDER BY ${orderBy} ${order}, id ${order} ${limit} ${offset}`,
        params
      ),
      this.#queryClient.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM (
           SELECT 1 FROM workflow_run ${whereSql} LIMIT ${QUERY_COUNT_CAP}
         ) AS capped`,
        countParams
      ),
    ])

    const runs = await this.#toRuns(rows, page.withSteps, this.#queryClient)
    return [runs, count.rows[0]?.count ?? 0]
  }

  async deleteExpired(opts: { batchSize?: number; maxBatches?: number } = {}) {
    const batchSize = opts.batchSize ?? DELETE_BATCH
    const maxBatches = opts.maxBatches ?? Number.POSITIVE_INFINITY
    let total = 0
    for (let batch = 0; batch < maxBatches; batch++) {
      const { rows } = await this.#client.query<{ count: number }>(
        `WITH runs AS (
           DELETE FROM workflow_run WHERE id IN (
             SELECT id FROM workflow_run
             WHERE retain_until <= now() AND retain_until IS NOT NULL
               AND deleted_at IS NULL AND status = ANY($1::text[])
             ORDER BY retain_until
             LIMIT $2
             FOR UPDATE SKIP LOCKED
           )
           RETURNING id
         ), ${deleteRunChildren("runs")}
         SELECT count(*)::int AS count FROM runs`,
        [FINAL, batchSize]
      )
      const count = rows[0]?.count ?? 0
      total += count
      if (count < batchSize) {
        return total
      }
    }
    return total
  }

  async deleteOrphans(opts: {
    limit: number
    outboxStaleMs: number
    deadOutboxRetentionMs?: number
  }) {
    const { rows } = await this.#client.query<{ count: number }>(
      `WITH timers AS (
         DELETE FROM workflow_timer WHERE id IN (
           SELECT t.id FROM workflow_timer t
           WHERE t.created_at < now() - ${ms("$3")}
             AND NOT EXISTS (SELECT 1 FROM workflow_run r WHERE r.id = t.run_id)
           LIMIT $1
           FOR UPDATE OF t SKIP LOCKED
         )
         RETURNING id
       ), outbox AS (
         DELETE FROM workflow_outbox WHERE id IN (
           SELECT o.id FROM workflow_outbox o
           WHERE o.status = 'staged' AND o.deleted_at IS NULL
             AND o.created_at < now() - ${ms("$2")}
             AND NOT EXISTS (
               SELECT 1 FROM workflow_outbox g
               JOIN workflow_run r ON r.id = g.run_id
               WHERE g.group_id = o.group_id
             )
           LIMIT $1
           FOR UPDATE OF o SKIP LOCKED
         )
         RETURNING id
       ), dead AS (
         DELETE FROM workflow_outbox WHERE id IN (
           SELECT id FROM workflow_outbox
           WHERE status = 'dead' AND deleted_at IS NULL
             AND updated_at < now() - ${ms("$4")}
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         RETURNING id
       )
       SELECT ((SELECT count(*) FROM timers) + (SELECT count(*) FROM outbox)
         + (SELECT count(*) FROM dead))::int AS count`,
      [
        opts.limit,
        opts.outboxStaleMs,
        ORPHAN_TIMER_GRACE_MS,
        opts.deadOutboxRetentionMs ?? DEFAULT_DEAD_OUTBOX_RETENTION_MS,
      ]
    )
    return rows[0]?.count ?? 0
  }

  async now() {
    const { rows } = await this.#client.query<{ now: Date }>(
      `SELECT now() AS now`
    )
    return rows[0].now
  }

  async nextWorkDueAt(due: {
    known: Array<{ workflowId: string; hash: string }>
    loadable: string[]
    mismatchGraceMs: number
    scheduledWorkflowIds: string[]
  }) {
    if (
      !due.known.length &&
      !due.loadable.length &&
      !due.scheduledWorkflowIds.length
    ) {
      return null
    }
    const { rows } = await this.#client.query<{ next: Date | null }>(
      `SELECT LEAST(
         (SELECT min(GREATEST(
             t.due_at,
             COALESCE(t.claimed_until, t.due_at),
             CASE WHEN t.workflow_id = ANY($3::text[])
                    OR t.definition_hash = k.hash
                  THEN t.due_at
                  ELSE t.created_at + ${ms("$4")}
             END))
          FROM workflow_timer t
          LEFT JOIN unnest($1::text[], $2::text[]) AS k(workflow_id, hash)
            ON k.workflow_id = t.workflow_id
          WHERE t.deleted_at IS NULL
            AND (t.workflow_id = ANY($3::text[]) OR k.workflow_id IS NOT NULL)),
         (SELECT min(GREATEST(next_fire_at, COALESCE(claimed_until, next_fire_at)))
          FROM workflow_schedule
          WHERE next_fire_at IS NOT NULL AND deleted_at IS NULL
            AND workflow_id = ANY($5::text[])
            AND (remaining IS NULL OR remaining > 0))
       ) AS next`,
      [
        due.known.map((k) => k.workflowId),
        due.known.map((k) => k.hash),
        due.loadable,
        due.mismatchGraceMs,
        due.scheduledWorkflowIds,
      ]
    )
    const next = rows[0]?.next
    return next ? new Date(next) : null
  }

  async scheduleTimers(
    timers: NewTimer[],
    opts: { onlyEarlier?: boolean } = {}
  ) {
    if (!timers.length) {
      return
    }
    await this.#client.query(upsertTimers("$1", "", !!opts.onlyEarlier), [
      this.#timersJson(timers),
    ])
  }

  async claimDueTimers(
    owner: string,
    limit: number,
    known: Array<{ workflowId: string; hash: string }>,
    opts: ClaimTimerOptions
  ): Promise<TimerRecord[]> {
    if ((!known.length && !opts.loadable?.length) || limit <= 0) {
      return []
    }
    const { rows } = await this.#client.query(
      claimSql({
        table: "workflow_timer",
        alias: "t",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "claimed_until",
        alsoSet: ["updated_at = now()"],
        where: `t.due_at <= now()
           AND t.deleted_at IS NULL
           AND (t.claimed_until IS NULL OR t.claimed_until < now()
             OR ($8::bigint IS NOT NULL AND EXISTS (
               SELECT 1 FROM workflow_worker w
               WHERE w.id = t.claimed_by
                 AND w.heartbeat_at < now() - ${ms("$8")}
             )))
           AND (t.workflow_id = ANY($7::text[]) OR EXISTS (
             SELECT 1 FROM unnest($3::text[], $4::text[]) AS k(workflow_id, hash)
             WHERE k.workflow_id = t.workflow_id
               AND (t.definition_hash = k.hash
                 OR t.created_at <= now() - ${ms("$5")})
           ))`,
        orderBy: "t.due_at",
        limit: "$6",
        returning: TIMER_COLUMNS,
      }),
      [
        owner,
        opts.claimMs,
        known.map((k) => k.workflowId),
        known.map((k) => k.hash),
        opts.mismatchGraceMs,
        limit,
        opts.loadable ?? [],
        opts.ownerTimeoutMs ?? null,
      ]
    )
    return rows.map((row) => this.#toTimer(row))
  }

  async completeTimer(id: string, generation: number) {
    const { rowCount } = await this.#client.query(
      `DELETE FROM workflow_timer WHERE id = $1 AND generation = $2`,
      [id, generation]
    )
    return rowCount > 0
  }

  async deferTimer(id: string, generation: number, delayMs: number) {
    await this.#client.query(
      `UPDATE workflow_timer
       SET claimed_by = NULL, claimed_until = NULL,
           due_at = now() + ${ms("$3")},
           updated_at = now()
       WHERE id = $1 AND generation = $2`,
      [id, generation, delayMs]
    )
  }

  async upsertSchedule(spec: ScheduleSpec, nextFireAt: Date | null) {
    await this.#client.query(
      `INSERT INTO workflow_schedule (
         workflow_id, cron, interval_ms, concurrency, number_of_executions,
         remaining, definition_hash, next_fire_at, last_seen_at
       ) VALUES ($1, $2, $3, $4, $5, $5, $6, $7, now())
       ON CONFLICT (workflow_id) DO UPDATE SET
         concurrency = excluded.concurrency,
         definition_hash = excluded.definition_hash,
         last_seen_at = now(),
         updated_at = now(),
         remaining = CASE
           WHEN workflow_schedule.number_of_executions IS DISTINCT FROM excluded.number_of_executions
             OR workflow_schedule.cron IS DISTINCT FROM excluded.cron
             OR workflow_schedule.interval_ms IS DISTINCT FROM excluded.interval_ms
           THEN excluded.remaining ELSE workflow_schedule.remaining END,
         next_fire_at = CASE
           WHEN workflow_schedule.number_of_executions IS DISTINCT FROM excluded.number_of_executions
             OR workflow_schedule.cron IS DISTINCT FROM excluded.cron
             OR workflow_schedule.interval_ms IS DISTINCT FROM excluded.interval_ms
           THEN excluded.next_fire_at ELSE workflow_schedule.next_fire_at END,
         number_of_executions = excluded.number_of_executions,
         cron = excluded.cron,
         interval_ms = excluded.interval_ms`,
      [
        spec.workflowId,
        spec.cron ?? null,
        spec.intervalMs === null || spec.intervalMs === undefined
          ? null
          : String(Math.round(spec.intervalMs)),
        spec.concurrency,
        spec.numberOfExecutions ?? null,
        spec.definitionHash,
        nextFireAt,
      ]
    )
  }

  async removeSchedule(workflowId: string) {
    await this.#client.query(
      `DELETE FROM workflow_schedule WHERE workflow_id = $1`,
      [workflowId]
    )
  }

  async listSchedules(): Promise<ScheduleRecord[]> {
    const { rows } = await this.#queryClient.query(
      `SELECT ${SCHEDULE_COLUMNS} FROM workflow_schedule
       WHERE deleted_at IS NULL ORDER BY workflow_id`
    )
    return rows.map((row) => this.#toSchedule(row))
  }

  async claimDueSchedules(
    owner: string,
    limit: number,
    workflowIds: string[],
    claimMs: number
  ): Promise<ClaimedSchedule[]> {
    if (!workflowIds.length || limit <= 0) {
      return []
    }
    const { rows } = await this.#client.query(
      claimSql({
        table: "workflow_schedule",
        key: "workflow_id",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "claimed_until",
        alsoSet: ["updated_at = now()"],
        where: `workflow_id = ANY($3::text[])
           AND next_fire_at <= now() AND next_fire_at IS NOT NULL
           AND deleted_at IS NULL
           AND (claimed_until IS NULL OR claimed_until < now())
           AND (remaining IS NULL OR remaining > 0)`,
        orderBy: "next_fire_at",
        limit: "$4",
        returning: `${SCHEDULE_COLUMNS}, now() AS db_now`,
      }),
      [owner, claimMs, workflowIds, limit]
    )
    return rows.map((row) => ({
      schedule: this.#toSchedule(row),
      now: row.db_now,
    }))
  }

  async triggerSchedule(
    input: TriggerScheduleInput
  ): Promise<TriggerScheduleResult> {
    const { run, lease, timers = [], forbidIfActive } = input.fire
    const token = ulid()
    const { rows } = await this.#client.query<Record<string, any>>(
      `WITH sched AS (
         SELECT workflow_id, last_transaction_id, remaining
         FROM workflow_schedule
         WHERE workflow_id = $1 AND claimed_by = $2
         FOR UPDATE
       ),
       active AS (
         SELECT EXISTS (
           SELECT 1 FROM sched s
           JOIN workflow_run r
             ON r.workflow_id = s.workflow_id
             AND r.transaction_id = s.last_transaction_id
           WHERE $4::boolean
             AND s.last_transaction_id IS NOT NULL
             AND r.status <> ALL($5::text[])
             AND r.deleted_at IS NULL
         ) AS is_active
       ),
       updated AS (
         UPDATE workflow_schedule w SET
           next_fire_at = CASE
             WHEN (SELECT is_active FROM active) THEN $3::timestamptz
             WHEN w.remaining IS NOT NULL AND w.remaining - 1 <= 0 THEN NULL
             ELSE $3::timestamptz
           END,
           remaining = CASE
             WHEN (SELECT is_active FROM active) THEN w.remaining
             WHEN w.remaining IS NOT NULL THEN w.remaining - 1
             ELSE NULL
           END,
           last_transaction_id = CASE
             WHEN (SELECT is_active FROM active) THEN w.last_transaction_id
             ELSE $8::text
           END,
           claimed_by = NULL,
           claimed_until = NULL,
           updated_at = now()
         WHERE w.workflow_id IN (SELECT workflow_id FROM sched)
         RETURNING w.workflow_id
       ),
       created AS (
         INSERT INTO workflow_run (${RUN_INSERT_COLUMNS})
         SELECT ${runInsertValues(6)}
         FROM updated
         WHERE NOT (SELECT is_active FROM active)
         ON CONFLICT DO NOTHING
         RETURNING ${RUN_COLUMNS}
       ),
       timers AS (${upsertTimers(`$${RUN_PARAMS + 6}`, "created")})
       SELECT
         EXISTS (SELECT 1 FROM updated) AS matched,
         (SELECT is_active FROM active) AS is_active,
         created.id IS NOT NULL AS run_created,
         created.*
       FROM (SELECT 1) AS _one
       LEFT JOIN created ON true`,
      [
        input.workflowId,
        input.owner,
        input.nextFireAt,
        forbidIfActive,
        FINAL,
        ...this.#runParams(run, lease, token),
        this.#timersJson(timers),
      ]
    )

    const row = rows[0]
    if (!row?.matched) {
      return { kind: "lost" }
    }
    if (row.is_active) {
      return { kind: "skipped", reason: "active" }
    }
    if (!row.run_created) {
      return { kind: "duplicate" }
    }
    return {
      kind: "created",
      run: this.#toRun(row),
      lease: { runId: run.id, owner: lease.owner, token },
    }
  }

  async touchSchedules(workflowIds: string[]) {
    if (!workflowIds.length) {
      return
    }
    await this.#client.query(
      `UPDATE workflow_schedule SET last_seen_at = now(), updated_at = now()
       WHERE workflow_id = ANY($1::text[])`,
      [workflowIds]
    )
  }

  async deleteStaleSchedules(olderThan: Date) {
    const { rowCount } = await this.#client.query(
      `DELETE FROM workflow_schedule WHERE last_seen_at < $1`,
      [olderThan]
    )
    return rowCount
  }

  async heartbeat(
    worker: WorkerInfo,
    opts: { liveMs: number; renewRunIds?: string[]; leaseTtlMs?: number }
  ) {
    // The statement does not see its own insert, so this worker is added to
    // the live ones by hand.
    const { rows } = await this.#heartbeatClient.query<{
      reaper: string | null
    }>(
      `WITH beat AS (
         INSERT INTO workflow_worker (id, mode, started_at, heartbeat_at)
         VALUES ($1, $2, now(), now())
         ON CONFLICT (id) DO UPDATE SET
           heartbeat_at = now(), mode = excluded.mode, updated_at = now()
         RETURNING id, mode
       ), renewed AS (
         UPDATE workflow_run
         SET lease_expires_at = now() + ${ms("$5")}
         WHERE lease_owner = $1
           AND id = ANY($4::text[])
           AND deleted_at IS NULL
       )
       SELECT min(id) AS reaper FROM (
         SELECT id FROM workflow_worker
         WHERE heartbeat_at > now() - ${ms("$3")} AND mode <> 'server'
         UNION
         SELECT id FROM beat WHERE mode <> 'server'
       ) live`,
      [
        worker.id,
        worker.mode,
        opts.liveMs,
        opts.renewRunIds ?? [],
        opts.leaseTtlMs ?? opts.liveMs,
      ]
    )
    return { reaper: rows[0]?.reaper ?? null }
  }

  async removeWorker(workerId: string) {
    await this.#client.query(`DELETE FROM workflow_worker WHERE id = $1`, [
      workerId,
    ])
  }

  async refreshWorkerHeartbeats() {
    await this.#client.query(`UPDATE workflow_worker SET heartbeat_at = now()`)
  }

  async deleteStaleWorkers(heartbeatCutoff: Date) {
    const { rowCount } = await this.#client.query(
      `DELETE FROM workflow_worker WHERE heartbeat_at < $1`,
      [heartbeatCutoff]
    )
    return rowCount
  }

  async scheduleExpiredLeaseResumes(
    limit: number,
    opts: { cancel?: boolean } = {}
  ) {
    // Locking the runs makes concurrent reapers skip each other's runs until
    // the resume timers exist.
    const { rows } = await this.#client.query<{ run_id: string }>(
      `WITH expired AS (
         SELECT r.id, r.workflow_id, r.definition_hash, r.status, r.lease_token
         FROM workflow_run r
         WHERE r.status IN ('running', 'compensating') AND r.deleted_at IS NULL
           AND (r.lease_token IS NULL OR r.lease_expires_at < now())
           AND NOT EXISTS (
             SELECT 1 FROM workflow_timer t
             WHERE t.run_id = r.id AND t.kind = 'resume'
           )
         ORDER BY r.lease_expires_at NULLS FIRST, r.id
         LIMIT $1
         FOR UPDATE OF r SKIP LOCKED
       ), cancelled AS (
         UPDATE workflow_run r
         SET cancel_requested_at = COALESCE(r.cancel_requested_at, now()),
             updated_at = now()
         FROM expired e
         WHERE $2::boolean AND r.id = e.id AND e.status = 'running'
           AND e.lease_token IS NOT NULL
       )
       ${insertResumeTimers(
         "expired",
         "ON CONFLICT (id) DO NOTHING RETURNING run_id"
       )}`,
      [limit, !!opts.cancel]
    )
    return rows.map((row) => row.run_id)
  }

  async scheduleStrandedResumes(after: string | null, limit: number) {
    const { rows } = await this.#client.query<{
      last: string | null
      run_ids: string[]
    }>(
      `WITH page AS (
         SELECT id, workflow_id, definition_hash, lease_token,
                lease_expires_at
         FROM workflow_run
         WHERE status = 'waiting' AND deleted_at IS NULL
           AND ($1::text IS NULL OR id > $1::text)
         ORDER BY id
         LIMIT $2
       ), stranded AS (
         SELECT p.id, p.workflow_id, p.definition_hash FROM page p
         WHERE (p.lease_token IS NULL OR p.lease_expires_at < now())
           AND NOT EXISTS (
             SELECT 1 FROM workflow_timer t
             WHERE t.run_id = p.id AND t.kind IN ('resume', 'retry')
           )
           AND (
             EXISTS (
               SELECT 1 FROM workflow_step s
               WHERE s.run_id = p.id AND s.status = 'running'
                 AND s.deleted_at IS NULL
             )
             OR NOT EXISTS (
               SELECT 1 FROM workflow_step s
               WHERE s.run_id = p.id
                 AND s.status IN ('waiting', 'retry_scheduled')
                 AND s.deleted_at IS NULL
             )
           )
       ), timers AS (${insertResumeTimers(
         "stranded",
         "ON CONFLICT (id) DO NOTHING RETURNING run_id"
       )}
       )
       SELECT
         CASE WHEN (SELECT count(*) FROM page) < $2 THEN NULL
              ELSE (SELECT max(id) FROM page) END AS last,
         COALESCE((SELECT array_agg(run_id) FROM timers), '{}') AS run_ids`,
      [after, limit]
    )
    return { runIds: rows[0].run_ids, last: rows[0].last }
  }

  async recoverOrphanedSteps(heartbeatCutoff: Date) {
    const { rows } = await this.#client.query<{ run_id: string }>(
      `WITH steps AS (
         UPDATE workflow_step SET owner = NULL, updated_at = now(),
           status = CASE WHEN status = 'waiting' THEN 'running' ELSE status END
         WHERE status IN ('waiting', 'compensating') AND owner IS NOT NULL
           AND deleted_at IS NULL
           AND owner NOT IN (
             SELECT id FROM workflow_worker WHERE heartbeat_at > $1
           )
         RETURNING run_id
       ), timers AS (${insertResumeTimers(
         "workflow_run WHERE id IN (SELECT run_id FROM steps)",
         timerConflict(true)
       )}
       )
       SELECT run_id FROM steps`,
      [heartbeatCutoff]
    )
    return [...new Set(rows.map((row) => row.run_id))]
  }

  async recoverUnstartedSteps(
    owner: string,
    running: OwnedStepRef[],
    minAgeMs: number
  ) {
    const { rows } = await this.#client.query<{ run_id: string }>(
      `WITH steps AS (
         UPDATE workflow_step s SET owner = NULL, updated_at = now(),
           status = CASE WHEN s.status = 'waiting' THEN 'running'
             ELSE s.status END
         WHERE s.status IN ('waiting', 'compensating') AND s.owner = $1
           AND s.deleted_at IS NULL
           AND s.updated_at < now() - ${ms("$5")}
           AND NOT EXISTS (
             SELECT 1 FROM unnest($2::text[], $3::text[], $4::int[])
               AS k(run_id, step_id, attempt)
             WHERE k.run_id = s.run_id AND k.step_id = s.step_id
               AND k.attempt = s.attempt
           )
         RETURNING s.run_id
       ), timers AS (${insertResumeTimers(
         "workflow_run WHERE id IN (SELECT run_id FROM steps)",
         timerConflict()
       )}
       )
       SELECT run_id FROM steps`,
      [
        owner,
        running.map((r) => r.runId),
        running.map((r) => r.stepId),
        running.map((r) => r.attempt),
        minAgeMs,
      ]
    )
    return [...new Set(rows.map((row) => row.run_id))]
  }

  async clearStepOwner(
    runId: string,
    stepId: string,
    attempt: number,
    output?: { output: unknown; compensateInput: unknown }
  ) {
    const same = !!output && sameJson(output.output, output.compensateInput)
    const { rows } = await this.#client.query<{ status: string }>(
      `WITH steps AS (
         UPDATE workflow_step SET owner = NULL, updated_at = now(),
           has_output = has_output OR (status = 'compensating' AND $4),
           output = CASE WHEN status = 'compensating' AND $4 AND NOT has_output
             THEN $5::text ELSE output END,
           compensate_input = CASE
             WHEN status = 'compensating' AND $4 AND NOT has_output
             THEN $6::text ELSE compensate_input END,
           compensate_uses_output = CASE
             WHEN status = 'compensating' AND $4 AND NOT has_output
             THEN $7 ELSE compensate_uses_output END
         WHERE run_id = $1 AND step_id = $2 AND attempt = $3
           AND status IN ('waiting', 'compensating') AND owner IS NOT NULL
         RETURNING run_id, status
       ), timers AS (${insertResumeTimers(
         `workflow_run WHERE id IN (
            SELECT run_id FROM steps WHERE status = 'compensating')`,
         timerConflict(true)
       )}
       )
       SELECT status FROM steps`,
      [
        runId,
        stepId,
        attempt,
        !!output,
        output ? this.#json(output.output) : null,
        output && !same ? this.#json(output.compensateInput) : null,
        same,
      ]
    )
    return rows[0]?.status === "compensating"
  }

  async stageOutbox(rows: OutboxRow[]) {
    if (!rows.length) {
      return
    }
    await this.#client.query(
      `INSERT INTO workflow_outbox (
         id, group_id, run_id, step_id, attempt, status, message
       )
       SELECT r.id, r.group_id, r.run_id, r.step_id, r.attempt, 'staged',
              r.message
       FROM jsonb_to_recordset($1::jsonb) AS r(
         id text, group_id text, run_id text, step_id text, attempt integer,
         message text
       )`,
      [this.#outboxJson(rows)]
    )
  }

  async deleteOutbox(filter: OutboxFilter) {
    const params: unknown[] = []
    const where: string[] = []
    const add = (sql: string, value: unknown) => {
      params.push(value)
      where.push(sql.replace("?", `$${params.length}`))
    }
    if (filter.groupId !== undefined) add("group_id = ?", filter.groupId)
    if (filter.runId !== undefined) add("run_id = ?", filter.runId)
    if (filter.stepId !== undefined) add("step_id = ?", filter.stepId)
    if (filter.attempt !== undefined) add("attempt = ?", filter.attempt)
    if (!where.length && !filter.names) {
      return
    }
    if (!filter.names) {
      await this.#client.query(
        `DELETE FROM workflow_outbox WHERE ${where.join(" AND ")}`,
        params
      )
      return
    }

    params.push(filter.names)
    const { rows } = await this.#client.query(
      `SELECT id, message FROM workflow_outbox
       WHERE ${[...where, "true"].join(" AND ")} AND EXISTS (
         SELECT 1 FROM jsonb_array_elements(message::jsonb) AS m
         WHERE m->>'name' = ANY($${params.length}::text[]))`,
      params
    )
    // Filtered here rather than in SQL, which would reorder the keys of the
    // messages that stay. A row changed since it was read is left alone.
    const named = (message: unknown) =>
      filter.names!.includes((message as { name?: string } | null)?.name!)
    const changes = rows.map((row) => {
      const kept = this.#parse<unknown[]>(row.message)!.filter(
        (message) => !named(message)
      )
      return {
        id: row.id,
        read: row.message,
        message: kept.length ? this.#json(kept) : null,
      }
    })
    if (!changes.length) {
      return
    }
    await this.#client.query(
      `WITH c AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS c(id text, read text, message text)
       ), deleted AS (
         DELETE FROM workflow_outbox o USING c
         WHERE o.id = c.id AND o.message = c.read AND c.message IS NULL
       )
       UPDATE workflow_outbox o SET message = c.message, updated_at = now()
       FROM c
       WHERE o.id = c.id AND o.message = c.read AND c.message IS NOT NULL`,
      [serialize(changes)]
    )
  }

  async markOutboxReady(groupId: string) {
    await this.#client.query(
      `UPDATE workflow_outbox SET status = 'ready', updated_at = now()
       WHERE group_id = $1 AND status = 'staged'`,
      [groupId]
    )
  }

  async claimOutbox(
    owner: string,
    limit: number,
    claimMs: number,
    groupId?: string
  ): Promise<OutboxRow[]> {
    const { rows } = await this.#client.query(
      claimSql({
        table: "workflow_outbox",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "claimed_until",
        alsoSet: ["updated_at = now()"],
        where: `status = 'ready' AND deleted_at IS NULL
           AND ($4::text IS NULL OR group_id = $4)
           AND (claimed_until IS NULL OR claimed_until < now())`,
        orderBy: "claimed_until NULLS FIRST, id",
        limit: "$3",
        returning:
          "id, group_id, run_id, step_id, attempt, message::text AS message",
      }),
      [owner, claimMs, limit, groupId ?? null]
    )
    return rows
      .map((row) => this.#toOutboxRow(row))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }

  async deleteOutboxIds(ids: string[], owner: string) {
    if (!ids.length) {
      return
    }
    await this.#client.query(
      `DELETE FROM workflow_outbox
       WHERE id = ANY($1::text[]) AND claimed_by = $2`,
      [ids, owner]
    )
  }

  async deferOutbox(ids: string[], owner: string, delayMs: number) {
    if (!ids.length) {
      return
    }
    await this.#client.query(
      `UPDATE workflow_outbox
       SET claimed_until = now() + ${ms("$3")},
           updated_at = now()
       WHERE id = ANY($1::text[]) AND claimed_by = $2`,
      [ids, owner, Math.round(delayMs)]
    )
  }

  async failOutbox(
    failures: OutboxFailure[],
    owner: string,
    policy: OutboxRetryPolicy
  ): Promise<DeadOutboxRow[]> {
    if (!failures.length) {
      return []
    }
    // SET expressions read the attempts before the increment.
    const { rows } = await this.#client.query(
      `UPDATE workflow_outbox o SET
         attempts = o.attempts + 1,
         last_error = f.error,
         status = CASE WHEN o.attempts + 1 >= $3 THEN 'dead' ELSE o.status END,
         claimed_by = CASE WHEN o.attempts + 1 >= $3 THEN NULL
                           ELSE o.claimed_by END,
         claimed_until = CASE WHEN o.attempts + 1 >= $3 THEN NULL
           ELSE now() + ${backoffSql({
             attempts: "o.attempts",
             baseMs: "$4",
             maxMs: "$5",
           })} END,
         updated_at = now()
       FROM jsonb_to_recordset($1::jsonb) AS f(id text, error jsonb)
       WHERE o.id = f.id AND o.claimed_by = $2 AND o.status = 'ready'
       RETURNING o.id, o.group_id, o.run_id, o.step_id, o.attempt,
         o.message::text AS message, o.status, o.attempts,
         o.last_error::text AS last_error`,
      [
        serialize(
          [...new Map(failures.map((f) => [f.id, f])).values()].map((f) => ({
            id: f.id,
            error: f.error ?? null,
          }))
        ),
        owner,
        policy.maxAttempts,
        policy.baseDelayMs,
        policy.maxDelayMs,
      ]
    )
    return rows
      .filter((row) => row.status === "dead")
      .map((row) => ({
        ...this.#toOutboxRow(row),
        attempts: row.attempts,
        lastError: this.#parse(row.last_error) ?? null,
      }))
  }

  #dropJson(drop: OutboxDrop[]): string {
    return JSON.stringify(
      drop.map((d) => ({
        step_id: d.stepId ?? null,
        attempt: d.attempt ?? null,
      }))
    )
  }

  #outboxJson(rows: OutboxRow[]): string {
    return serialize(
      rows.map((row) => ({
        id: row.id,
        group_id: row.groupId,
        run_id: row.runId,
        step_id: row.stepId ?? null,
        attempt: row.attempt ?? null,
        message: this.#json(row.messages),
      }))
    )
  }

  #commitResult(row: Record<string, any>, changes: RunChanges): CommitResult {
    const claimed = (row.claimed_outbox ?? []) as Record<string, any>[]
    return {
      cancelRequested: !!row.cancel_requested_at,
      ...(claimed.length
        ? { claimedOutbox: claimed.map((c) => this.#toOutboxRow(c)) }
        : {}),
      ...(changes.completeParent
        ? {
            parentCompletion: row.parent_status
              ? {
                  ok: true,
                  status: row.parent_status,
                  timerGeneration: row.parent_generation ?? undefined,
                }
              : { ok: false },
          }
        : {}),
    }
  }

  #toOutboxRow(row: Record<string, any>): OutboxRow {
    return {
      id: row.id,
      groupId: row.group_id,
      runId: row.run_id,
      stepId: row.step_id,
      attempt: row.attempt,
      messages: this.#parse<unknown[]>(row.message) ?? [],
    }
  }

  #timersJson(timers: NewTimer[]): string {
    // One statement cannot write the same timer twice.
    const unique = [...new Map(timers.map((t) => [t.id, t])).values()]
    return JSON.stringify(
      unique.map((timer) => ({
        id: timer.id,
        kind: timer.kind,
        run_id: timer.runId,
        step_id: timer.stepId ?? null,
        attempt: timer.attempt ?? null,
        workflow_id: timer.workflowId,
        definition_hash: timer.definitionHash,
        delay_ms: Math.round(timer.delayMs),
      }))
    )
  }

  #toTimer(row: Record<string, any>): TimerRecord {
    return {
      id: row.id,
      kind: row.kind,
      runId: row.run_id,
      stepId: row.step_id,
      attempt: row.attempt,
      workflowId: row.workflow_id,
      definitionHash: row.definition_hash,
      dueAt: row.due_at,
      generation: row.generation,
    }
  }

  #toSchedule(row: Record<string, any>): ScheduleRecord {
    return {
      workflowId: row.workflow_id,
      cron: row.cron,
      intervalMs: row.interval_ms === null ? null : Number(row.interval_ms),
      concurrency: row.concurrency,
      numberOfExecutions: row.number_of_executions,
      remaining: row.remaining,
      definitionHash: row.definition_hash,
      nextFireAt: row.next_fire_at,
      lastTransactionId: row.last_transaction_id,
      lastSeenAt: row.last_seen_at,
    }
  }

  /**
   * Maps run rows, loading their steps in one query when asked.
   */
  async #toRuns(
    rows: Record<string, any>[],
    withSteps?: boolean,
    client = this.#client
  ) {
    const runs = rows.map((row) => this.#toRun(row))
    if (!withSteps || !runs.length) {
      return runs
    }
    if ("steps_json" in rows[0]) {
      runs.forEach((run, index) => {
        run.steps = this.#stepsFromJson(rows[index].steps_json)
      })
      return runs
    }
    const { rows: stepRows } = await client.query(
      `SELECT ${STEP_COLUMNS} FROM workflow_step WHERE run_id = ANY($1::text[])`,
      [runs.map((run) => run.id)]
    )
    const byRun = new Map(runs.map((run) => [run.id, run]))
    for (const run of runs) {
      run.steps = []
    }
    for (const row of stepRows) {
      byRun.get(row.run_id)!.steps!.push(this.#toStep(row))
    }
    return runs
  }

  async #stepStatus(runId: string, stepId: string) {
    const { rows } = await this.#client.query<{ status: StepRecord["status"] }>(
      `SELECT status FROM workflow_step WHERE run_id = $1 AND step_id = $2`,
      [runId, stepId]
    )
    return rows[0]?.status
  }

  #json(value: unknown): string | null {
    if (value === undefined) {
      return null
    }
    return serialize(value) ?? null
  }

  #parse<T>(text: string | null): T | undefined {
    return text === null || text === undefined
      ? undefined
      : deserialize<T>(text)
  }

  #stepRow(step: StepRecord) {
    const hasOutput = "output" in step || "compensateInput" in step
    const usesOutput = hasOutput && sameJson(step.output, step.compensateInput)
    return {
      step_id: step.stepId,
      status: step.status,
      attempt: step.attempt,
      has_output: hasOutput,
      output: hasOutput ? this.#json(step.output) : null,
      compensate_input:
        hasOutput && !usesOutput ? this.#json(step.compensateInput) : null,
      compensate_uses_output: usesOutput,
      error: step.error ? this.#json(step.error) : null,
      skip_reason: step.skipReason ?? null,
      pending_failure: step.pendingFailure ?? null,
      started_at: step.startedAt ? new Date(step.startedAt).getTime() : null,
      finished_at: step.finishedAt ? new Date(step.finishedAt).getTime() : null,
      owner: step.owner ?? null,
    }
  }

  #toRun(row: Record<string, any>): RunRecord {
    return {
      id: row.id,
      workflowId: row.workflow_id,
      transactionId: row.transaction_id,
      status: row.status,
      durability: row.durability,
      definitionHash: row.definition_hash,
      input: this.#parse(row.input),
      context: this.#parse(row.context) ?? {},
      metadata: this.#parse(row.metadata) ?? {},
      result: this.#parse(row.result),
      errors: this.#parse(row.errors) ?? [],
      flags: this.#parse(row.flags) ?? {},
      memo: this.#parse(row.memo) ?? null,
      parentRunId: row.parent_run_id,
      parentStepId: row.parent_step_id,
      rootRunId: row.root_run_id ?? null,
      parentStepAttempt: row.parent_step_attempt ?? null,
      completesParentStep: !!row.completes_parent_step,
      idempotent: row.idempotent,
      retentionMs:
        row.retention_ms === null || row.retention_ms === undefined
          ? null
          : Number(row.retention_ms),
      cancelRequestedAt: row.cancel_requested_at,
      deadlineAt: row.deadline_at,
      retainUntil: row.retain_until,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      finishedAt: row.finished_at,
    }
  }

  #stepsFromJson(value: unknown): StepRecord[] {
    const rows = (typeof value === "string" ? JSON.parse(value) : value) ?? []
    const at = (ms: unknown) =>
      ms === null || ms === undefined ? null : new Date(Number(ms))
    return (rows as Record<string, any>[]).map((row) =>
      this.#toStep({
        ...row,
        started_at: at(row.started_at),
        finished_at: at(row.finished_at),
      })
    )
  }

  #toStep(row: Record<string, any>): StepRecord {
    const step: StepRecord = {
      stepId: row.step_id,
      status: row.status,
      attempt: row.attempt,
      error: this.#parse(row.error) ?? null,
      skipReason: row.skip_reason,
      pendingFailure: this.#parse(row.pending_failure) ?? null,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      owner: row.owner,
    }
    if (row.has_output) {
      step.output = this.#parse(row.output)
      step.compensateInput = row.compensate_uses_output
        ? step.output
        : this.#parse(row.compensate_input)
    }
    return step
  }
}

/**
 * A step written without an output for the attempt whose output is stored,
 * such as an outside completion's, keeps that output.
 */
const KEEPS_STORED_OUTPUT = `(NOT excluded.has_output AND workflow_step.has_output
  AND excluded.attempt = workflow_step.attempt)`

/**
 * True when two values encode to the same JSON, so a step whose compensation
 * input is its output does not store the payload twice.
 */
function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true
  }
  if (
    left === undefined ||
    right === undefined ||
    left === null ||
    right === null
  ) {
    return left === right
  }
  try {
    return serialize(left) === serialize(right)
  } catch {
    return false
  }
}
