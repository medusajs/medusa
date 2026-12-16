import { monotonicFactory } from "ulid"
import { RunStatus } from "../definition/types"
import type { PeriodicTask } from "../recovery/periodic"
import type { RunScope } from "../runtime/scope"
import {
  CommitResult,
  OutboxDrop,
  OutboxFailure,
  OutboxRow,
  OutboxStore,
  RunChanges,
  RunRecord,
} from "../store/store"

/**
 * What the outbox uses from the engine it is given to.
 */
export interface OutboxHost {
  readonly instanceId: string
  currentScope(): RunScope | undefined
}

type OutboxChanges = NonNullable<RunChanges["outbox"]>

export interface OutboxOptions {
  /**
   * Delivers released messages, in the order they were staged. Delivery is at
   * least once: after a crash a message may be published again.
   */
  publish(messages: unknown[]): Promise<void>
  /**
   * The group a run's messages belong to, if any.
   */
  groupOf(run: Pick<RunRecord, "context">): string | undefined
  /**
   * Whether the run releases its group when it finishes. Runs started inside
   * another run's step usually share its group and do not.
   */
  releases(run: Pick<RunRecord, "context">): boolean
  /**
   * How often messages that failed to publish, or were left behind by a
   * crash, are published again. Also the delay after a message's first failed
   * attempt, which doubles with every attempt up to 10 minutes. Defaults to 5
   * seconds.
   */
  republishIntervalMs?: number
  /**
   * Failed attempts after which a stored message is dead: it is no longer
   * published and is kept for inspection for 30 days. Defaults to 10.
   */
  maxPublishAttempts?: number
  /**
   * Republishes only while there can be something to republish: for 10
   * minutes after boot and after this process fails to publish or delete
   * messages, and otherwise every 12 hours, so the store can go idle.
   * Messages a crashed instance claimed wait for that safety pass, or for
   * the next boot.
   */
  quiet?: boolean
  logger?: { warn(message: string): void }
}

export interface Outbox {
  /**
   * Stages messages for the current step. Must be called inside a step.
   */
  stage(groupId: string, messages: unknown[]): Promise<void>
  /**
   * Publishes what the group has staged so far.
   */
  release(groupId: string): Promise<void>
  discard(groupId: string, filter?: { names?: string[] }): Promise<void>
  /**
   * Whether the current step belongs to a run of this group.
   */
  owns(groupId: string): boolean

  // The engine calls these.
  attach(host: OutboxHost): void
  /**
   * A step attempt failed and is tried again: its messages are dropped.
   */
  attemptRetried(run: RunRecord, stepId: string, attempt: number): void
  stepCompensated(run: RunRecord, stepId: string): void
  /**
   * What a stored run's next commit writes: the messages its steps staged
   * since the last one, and those it drops.
   */
  pendingChanges(runId: string): OutboxChanges | undefined
  /**
   * What a stored run's final commit writes.
   */
  finalChanges(run: RunRecord, status: RunStatus): OutboxChanges | undefined
  finalCommitted(run: RunRecord, result: CommitResult): void
  runFinished(run: RunRecord): Promise<void>
  shutdown(): Promise<void>
  periodicTasks(): PeriodicTask[]
}

/**
 * The outbox changes a run's commit writes, with the final ones when given its
 * final status.
 */
export function outboxChanges(
  outbox: Outbox | undefined,
  run: RunRecord,
  finalStatus?: RunStatus
): Pick<RunChanges, "outbox"> {
  const pending = outbox?.pendingChanges(run.id)
  const final = finalStatus
    ? outbox?.finalChanges({ ...run, status: finalStatus }, finalStatus)
    : undefined
  if (!pending && !final) {
    return {}
  }
  const drop = [...(pending?.drop ?? []), ...(final?.drop ?? [])]
  return {
    outbox: { ...pending, ...final, ...(drop.length ? { drop } : {}) },
  }
}

const nextId = monotonicFactory()
const CLAIM_MS = 30_000
const BATCH = 500
const MAX_BATCHES_PER_TICK = 20
// Published messages are deleted in batches, at most this long after they
// were published. Until then their claim keeps them from being published again.
const DELETE_DELAY_MS = 20
// Groups this process wrote messages for are forgotten after a day, by when
// their root run has long released them.
const STORED_GROUP_TTL_MS = 24 * 60 * 60_000
const MAX_BACKOFF_MS = 10 * 60_000
const QUIET_SAFETY_MS = 12 * 60 * 60_000
// Single publishes that fail in a row before the transport counts as down.
const OUTAGE_AFTER = 3
const DEFAULT_MAX_PUBLISH_ATTEMPTS = 10

/**
 * Stages messages with the run that produced them and publishes them only
 * when the root run of their group succeeds. Messages of a retried attempt or
 * a compensated step are dropped. Runs that are never stored keep their
 * messages in memory. A stored run's messages are written with the commit
 * that records the step that staged them, and its final commit claims its
 * group's messages for publishing.
 */
export function createOutbox(
  store: OutboxStore,
  options: OutboxOptions
): Outbox {
  let host: OutboxHost | undefined
  const memory = new Map<string, OutboxRow[]>()
  // Messages of stored runs waiting for the run's next commit, by run id.
  const pending = new Map<string, OutboxRow[]>()
  // Messages of stored runs the run's next commit deletes, by run id.
  const drops = new Map<string, OutboxDrop[]>()
  // Groups this process wrote messages for, and when. A run that is not
  // stored releases its group in this process, so only its own children, run
  // here, can have written to it.
  const storedGroups = new Map<string, number>()
  // The messages a run's final commit claimed, by run id.
  const claimed = new Map<string, OutboxRow[]>()
  let deletes: string[] = []
  let deleteTimer: ReturnType<typeof setTimeout> | undefined

  const owner = () => host?.instanceId ?? "outbox"

  // A quiet outbox republishes until then, or once its safety interval passed.
  let republishUntil = 0
  let lastRepublish = 0
  const republishFor = (ms: number) => {
    republishUntil = Math.max(republishUntil, Date.now() + ms)
  }

  const markWritten = (rows: OutboxRow[]) => {
    for (const row of rows) {
      storedGroups.set(row.groupId, Date.now())
    }
  }

  const dropWithCommit = (
    run: Pick<RunRecord, "id" | "durability">,
    drop: OutboxDrop
  ) => {
    if (run.durability !== "none") {
      drops.set(run.id, [...(drops.get(run.id) ?? []), drop])
    }
  }

  const writeNow = async (rows: OutboxRow[]) => {
    if (!rows.length) {
      return
    }
    await store.stageOutbox(rows)
    markWritten(rows)
  }

  const dropPending = (
    predicate: (row: OutboxRow) => boolean,
    names?: string[]
  ) => {
    for (const [runId, rows] of pending) {
      const kept = withoutMessages(rows, predicate, names)
      kept.length ? pending.set(runId, kept) : pending.delete(runId)
    }
  }

  const flushDeletes = async () => {
    if (deleteTimer) {
      clearTimeout(deleteTimer)
      deleteTimer = undefined
    }
    const ids = deletes
    deletes = []
    if (!ids.length) {
      return
    }
    try {
      await store.deleteOutboxIds(ids, owner())
    } catch (error) {
      // They stay claimed and are published again once the claim expires.
      republishFor(CLAIM_MS + baseBackoffMs)
      warn(`Failed to delete ${ids.length} published outbox messages: ${error}`)
    }
  }

  const queueDelete = (ids: string[]) => {
    if (!ids.length) {
      return
    }
    deletes.push(...ids)
    if (deletes.length >= BATCH) {
      void flushDeletes()
    } else if (!deleteTimer) {
      deleteTimer = setTimeout(() => void flushDeletes(), DELETE_DELAY_MS)
      ;(deleteTimer as { unref?: () => void }).unref?.()
    }
  }

  const dropMemory = (
    predicate: (row: OutboxRow) => boolean,
    names?: string[]
  ) => {
    for (const [groupId, rows] of memory) {
      const kept = withoutMessages(rows, predicate, names)
      kept.length ? memory.set(groupId, kept) : memory.delete(groupId)
    }
  }

  /**
   * Messages of a run that is not stored that failed to publish are written
   * as ready, so whichever instance republishes picks them up.
   */
  const storeUnpublished = async (groupId: string, rows: OutboxRow[]) => {
    if (!rows.length) {
      return
    }
    republishFor(MAX_BACKOFF_MS + baseBackoffMs)
    try {
      await store.stageOutbox(rows)
      await store.markOutboxReady(groupId)
    } catch (error) {
      warn(
        `Failed to store ${rows.length} outbox messages of group ${groupId} that failed to publish; they are lost: ${error}`
      )
    }
  }

  const deliver = async (rows: OutboxRow[]) => {
    if (!rows.length) {
      return
    }
    rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    await options.publish(rows.flatMap((row) => row.messages))
  }

  const baseBackoffMs = options.republishIntervalMs ?? 5_000
  const retryPolicy = {
    baseDelayMs: baseBackoffMs,
    maxDelayMs: MAX_BACKOFF_MS,
    maxAttempts: options.maxPublishAttempts ?? DEFAULT_MAX_PUBLISH_ATTEMPTS,
  }
  const warn = (message: string) =>
    options.logger ? options.logger.warn(message) : console.warn(message)

  /**
   * Publishes claimed rows and deletes the published ones. When the batch
   * fails, rows are published one by one so one bad message does not hold
   * back the others. Each failed attempt is recorded on the row, which backs
   * it off and, after too many attempts, makes it dead. Rows not tried
   * because the transport looks down are deferred without an attempt.
   * Returns whether every row was published.
   */
  const deliverStored = async (rows: OutboxRow[]): Promise<boolean> => {
    if (!rows.length) {
      return true
    }
    try {
      await deliver(rows)
      await settle(rows, [])
      return true
    } catch (error) {
      if (rows.length === 1) {
        await settle([], [{ id: rows[0].id, error: describeError(error) }])
        return false
      }
    }

    const published: OutboxRow[] = []
    const failed: OutboxFailure[] = []
    let untried: OutboxRow[] = []
    let failedInRow = 0
    for (const [index, row] of rows.entries()) {
      if (!published.length && failedInRow >= OUTAGE_AFTER) {
        untried = rows.slice(index)
        break
      }
      try {
        await deliver([row])
        published.push(row)
        failedInRow = 0
      } catch (error) {
        failed.push({ id: row.id, error: describeError(error) })
        failedInRow++
      }
    }
    await settle(published, failed)
    await store.deferOutbox(
      untried.map((row) => row.id),
      owner(),
      baseBackoffMs
    )
    return !failed.length && !untried.length
  }

  const settle = async (published: OutboxRow[], failed: OutboxFailure[]) => {
    queueDelete(published.map((row) => row.id))
    if (!failed.length) {
      return
    }
    republishFor(MAX_BACKOFF_MS + baseBackoffMs)
    const dead = await store.failOutbox(failed, owner(), retryPolicy)
    for (const row of dead) {
      const names = row.messages
        .map((message) => (message as { name?: string } | null)?.name)
        .filter(Boolean)
        .join(", ")
      const reason = (row.lastError as { message?: string } | null)?.message
      warn(
        `Outbox messages ${row.id}${names ? ` (${names})` : ""} of group ${
          row.groupId
        } failed to publish ${row.attempts} times and will not be retried${
          reason ? `: ${reason}` : ""
        }`
      )
    }
  }

  /**
   * Publishes a group whose messages are in memory, or were claimed by the
   * root run's final commit.
   */
  const publishClaimed = async (groupId: string, stored: OutboxRow[]) => {
    const fromMemory = memory.get(groupId) ?? []
    memory.delete(groupId)
    try {
      await deliver([...fromMemory, ...stored])
    } catch (error) {
      await storeUnpublished(groupId, fromMemory)
      // Stored messages are retried one by one, then with a backoff.
      const ok = await deliverStored(stored)
      if (fromMemory.length || !ok) {
        throw error
      }
      return
    }
    await settle(stored, [])
  }

  /**
   * Claims every stored message of the group, then publishes them with what
   * it has in memory.
   */
  const publishGroup = async (groupId: string) => {
    let stored: OutboxRow[] = []
    for (;;) {
      const batch = await store.claimOutbox(owner(), BATCH, CLAIM_MS, groupId)
      stored = [...stored, ...batch]
      if (batch.length < BATCH) {
        break
      }
    }
    await publishClaimed(groupId, stored)
  }

  /**
   * The messages of a child that is not stored become the stored step's that
   * ran it, so they are released with its root run on whichever instance
   * finishes it.
   */
  const adoptIntoParentStep = async (run: RunRecord) => {
    const scope = host?.currentScope()
    if (!scope || scope.durability === "none" || scope.runId === run.id) {
      return
    }
    const rows = [...memory.values()]
      .flat()
      .filter((row) => row.runId === run.id)
      .map((row) => ({
        ...row,
        runId: scope.runId,
        stepId: scope.stepId ?? null,
        attempt: scope.attempt ?? null,
      }))
    dropMemory((row) => row.runId === run.id)
    if (scope.writesWithRun) {
      pending.set(scope.runId, [...(pending.get(scope.runId) ?? []), ...rows])
      return
    }
    await writeNow(rows)
  }

  /**
   * A failed release can leave messages ready but unpublished.
   */
  const republishOnError = async (fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (error) {
      republishFor(MAX_BACKOFF_MS + baseBackoffMs)
      throw error
    }
  }

  const outbox: Outbox = {
    async stage(groupId, messages) {
      const scope = host?.currentScope()
      if (!scope) {
        throw new Error(
          "Grouped messages can only be staged from inside a workflow step"
        )
      }
      if (!messages.length) {
        return
      }
      const rows: OutboxRow[] = [
        {
          id: nextId(),
          groupId,
          runId: scope.runId,
          stepId: scope.stepId ?? null,
          attempt: scope.attempt ?? null,
          messages: [...messages],
        },
      ]
      if (scope.durability === "none") {
        memory.set(groupId, [...(memory.get(groupId) ?? []), ...rows])
        return
      }
      if (scope.writesWithRun) {
        pending.set(scope.runId, [...(pending.get(scope.runId) ?? []), ...rows])
        return
      }
      await writeNow(rows)
    },

    release(groupId) {
      return republishOnError(async () => {
        const rows = [...pending.values()]
          .flat()
          .filter((row) => row.groupId === groupId)
        dropPending((row) => row.groupId === groupId)
        await writeNow(rows)
        await store.markOutboxReady(groupId)
        await publishGroup(groupId)
      })
    },

    async discard(groupId, filter = {}) {
      const ofGroup = (row: OutboxRow) => row.groupId === groupId
      dropMemory(ofGroup, filter.names)
      dropPending(ofGroup, filter.names)
      await store.deleteOutbox({ groupId, names: filter.names })
    },

    owns(groupId) {
      const scope = host?.currentScope()
      return !!scope && options.groupOf(scope) === groupId
    },

    attach(engine) {
      host = engine
    },

    attemptRetried(run, stepId, attempt) {
      const ofAttempt = (row: OutboxRow) =>
        row.runId === run.id && row.stepId === stepId && row.attempt === attempt
      dropMemory(ofAttempt)
      dropPending(ofAttempt)
      dropWithCommit(run, { stepId, attempt })
    },

    stepCompensated(run, stepId) {
      const ofStep = (row: OutboxRow) =>
        row.runId === run.id && row.stepId === stepId
      dropMemory(ofStep)
      dropPending(ofStep)
      dropWithCommit(run, { stepId })
    },

    pendingChanges(runId) {
      const rows = pending.get(runId) ?? []
      const drop = drops.get(runId) ?? []
      if (!rows.length && !drop.length) {
        return undefined
      }
      pending.delete(runId)
      drops.delete(runId)
      markWritten(rows)
      const stage = mergeAdjacent(rows)
      return {
        ...(stage.length ? { stage } : {}),
        ...(drop.length ? { drop } : {}),
      }
    },

    finalChanges(run, status) {
      const groupId = options.groupOf(run)
      if (!groupId) {
        return undefined
      }
      if (!options.releases(run)) {
        // A child that failed while its parent goes on loses its messages.
        return status !== "succeeded" && run.durability !== "none"
          ? { drop: [{}] }
          : undefined
      }
      return status === "succeeded"
        ? { readyGroup: groupId, claim: { owner: owner(), claimMs: CLAIM_MS } }
        : { discardGroup: groupId }
    },

    finalCommitted(run, result) {
      if (result.claimedOutbox?.length) {
        claimed.set(run.id, result.claimedOutbox)
      }
    },

    runFinished(run) {
      return republishOnError(async () => {
        const stored = claimed.get(run.id) ?? []
        pending.delete(run.id)
        drops.delete(run.id)
        claimed.delete(run.id)

        const groupId = options.groupOf(run)
        if (!groupId) {
          return
        }

        if (!options.releases(run)) {
          if (run.status !== "succeeded") {
            dropMemory((row) => row.runId === run.id)
          } else if (run.durability === "none") {
            await adoptIntoParentStep(run)
          }
          return
        }

        // A run that is never stored only reaches the store for messages
        // that stored runs of its group wrote here.
        const groupStored = storedGroups.has(groupId)
        storedGroups.delete(groupId)

        if (run.status === "succeeded") {
          if (run.durability !== "none") {
            await publishClaimed(groupId, stored)
          } else if (groupStored) {
            await store.markOutboxReady(groupId)
            await publishGroup(groupId)
          } else {
            await publishClaimed(groupId, [])
          }
          return
        }

        memory.delete(groupId)
        if (run.durability === "none" && groupStored) {
          await store.deleteOutbox({ groupId })
        }
      })
    },

    shutdown() {
      return flushDeletes()
    },

    periodicTasks() {
      // Covers messages a crashed process claimed or backed off.
      republishFor(MAX_BACKOFF_MS + baseBackoffMs)
      return [
        {
          name: "outbox-republish",
          everyMs: options.republishIntervalMs ?? 5_000,
          run: async () => {
            const now = Date.now()
            if (
              options.quiet &&
              now > republishUntil &&
              now - lastRepublish < QUIET_SAFETY_MS
            ) {
              return
            }
            lastRepublish = now
            const staleBefore = now - STORED_GROUP_TTL_MS
            for (const [groupId, at] of storedGroups) {
              if (at < staleBefore) {
                storedGroups.delete(groupId)
              }
            }
            for (let i = 0; i < MAX_BATCHES_PER_TICK; i++) {
              const stored = await store.claimOutbox(owner(), BATCH, CLAIM_MS)
              const ok = await deliverStored(stored)
              if (!ok || stored.length < BATCH) {
                break
              }
            }
          },
        },
      ]
    },
  }

  return outbox
}

/**
 * Rows without the messages matching `names` among those `predicate` matches,
 * or without the matching rows when no names are given.
 */
function withoutMessages(
  rows: OutboxRow[],
  predicate: (row: OutboxRow) => boolean,
  names?: string[]
): OutboxRow[] {
  const named = (message: unknown) =>
    names!.includes((message as { name?: string } | null)?.name!)
  return rows.flatMap((row) => {
    if (!predicate(row)) {
      return [row]
    }
    const messages = names ? row.messages.filter((m) => !named(m)) : []
    return messages.length ? [{ ...row, messages }] : []
  })
}

/**
 * Puts the messages of rows staged one after the other by the same step
 * attempt into one row, so a commit writes one row per step attempt. Rows of
 * other steps in between keep the order the messages were staged in.
 */
function mergeAdjacent(rows: OutboxRow[]): OutboxRow[] {
  const merged: OutboxRow[] = []
  for (const row of rows) {
    const last = merged[merged.length - 1]
    if (
      last &&
      last.groupId === row.groupId &&
      last.stepId === row.stepId &&
      last.attempt === row.attempt
    ) {
      merged[merged.length - 1] = {
        ...last,
        messages: [...last.messages, ...row.messages],
      }
    } else {
      merged.push(row)
    }
  }
  return merged
}

function describeError(error: unknown): { name?: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message }
  }
  return { message: String(error) }
}
