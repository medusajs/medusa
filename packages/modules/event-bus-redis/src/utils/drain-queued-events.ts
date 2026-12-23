import type { EventBusTypes } from "@medusajs/framework/types"
import { Job, JobType, Queue } from "bullmq"
import Redis, { RedisOptions } from "ioredis"
import { JobData } from "../types"

/**
 * A job left in this provider's queue: an event not delivered yet, with the
 * progress it had made.
 *
 * - `sourceId` is the queue, the job id and when the job was added: unique
 *   across queues, and across jobs that reused a custom `jobId`.
 * - `options` are the job's, such as `attempts`, `backoff`, `priority` and
 *   `jobId`. `jobId` is the one the event was emitted with: this provider
 *   stores it with `:` replaced by `|`, which is reversed here.
 * - `availableAt` is when the job is due: when it was added for a waiting or
 *   prioritized job, so the jobs keep their order, or the end of its delay or
 *   backoff for a delayed one.
 * - `position` is the job's place among all the jobs of the drain, in the
 *   order they were added.
 */
export type QueuedEventJob = EventBusTypes.ImportedEventBusMessage & {
  metadata?: Record<string, unknown>
  options: Record<string, unknown>
  attemptsMade: number
  completedSubscriberIds: string[]
  availableAt: Date
  position: number
}

export type DrainQueuedEventsOptions = {
  /**
   * The Redis the queue is in.
   */
  redisUrl: string
  /**
   * Options for the ioredis connection, as this provider's `redisOptions`.
   */
  redisOptions?: RedisOptions
  /**
   * @defaultValue "events-queue"
   */
  queueName?: string
  /**
   * @defaultValue "RedisEventBusService"
   */
  prefix?: string
  /**
   * How many jobs are handed to `move` at most at once.
   *
   * @defaultValue 500
   */
  batchSize?: number
  /**
   * Also moves active jobs whose worker lock expired: their worker stopped
   * before finishing them, and no worker of this provider is left to retry
   * them. Jobs a running worker holds stay.
   */
  includeOrphanedActive?: boolean
  /**
   * Takes a lock in the queue's Redis for the drain, so concurrent drains
   * don't move the same jobs. A drain that finds the lock taken moves nothing
   * and returns `busy`.
   */
  exclusive?: boolean
  /**
   * Stops the drain after the batch being moved.
   */
  signal?: AbortSignal
}

export type DrainQueuedEventsResult = {
  /**
   * Jobs handed to `move`.
   */
  moved: number
  /**
   * Jobs left in the queue because a worker took them meanwhile, or held
   * them when the drain read them.
   */
  skipped: number
  /**
   * Another exclusive drain held the lock, so nothing was read.
   */
  busy: boolean
}

// A paused queue keeps its jobs in "wait".
const QUEUED_STATES: JobType[] = ["wait", "prioritized", "delayed"]
// BullMQ keeps a delayed job's due time in its score, shifted by 12 bits.
const DELAYED_SCORE_SHIFT = 0x1000
const CONNECT_ATTEMPTS = 3
// Longer than any batch takes, so the lock is refreshed before it expires.
const LOCK_TTL_MS = 60_000
const REFRESH_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`
const RELEASE_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`

/**
 * Hands the jobs still queued (waiting, prioritized and delayed, not
 * active, completed or failed) to `move`, a batch at a time and in the order
 * they were added. Used to move events to another event bus when a project
 * switches providers.
 *
 * Each batch is removed from the queue before `move` gets it, so a job a
 * worker takes meanwhile stays with the worker and is not moved. Until `move`
 * resolves, the removed jobs are kept in the queue's Redis, under
 * `<prefix>:<queue>:drain-in-flight`, and the next drain hands them to
 * `move` first: a drain that stops or fails after removing a batch loses
 * nothing, and `move` gets the batch again. Grouped events not released yet
 * are not in the queue, so they are not moved.
 */
export async function drainQueuedEvents(
  options: DrainQueuedEventsOptions,
  move: (jobs: QueuedEventJob[]) => Promise<void>
): Promise<DrainQueuedEventsResult> {
  const queueName = options.queueName ?? "events-queue"
  const prefix = options.prefix ?? "RedisEventBusService"
  const batchSize = Math.max(1, options.batchSize ?? 500)
  const states: JobType[] = options.includeOrphanedActive
    ? [...QUEUED_STATES, "active"]
    : QUEUED_STATES
  // Fails rather than retrying forever when Redis is unreachable or drops.
  const connection = new Redis(options.redisUrl, {
    connectTimeout: 10_000,
    ...options.redisOptions,
    lazyConnect: true,
    maxRetriesPerRequest: CONNECT_ATTEMPTS,
    retryStrategy: (times) => (times > CONNECT_ATTEMPTS ? null : 500),
  })
  let queue: Queue | undefined
  const perState = Math.max(1, Math.floor(batchSize / states.length))
  const result: DrainQueuedEventsResult = { moved: 0, skipped: 0, busy: false }
  let position = 0
  // Jobs not read again: those a worker took or that failed to be removed,
  // which can come back to the queued states, and active jobs a worker holds.
  const skipped = new Set<string>()
  const lockKey = `${prefix}:${queueName}:drain-lock`
  const inFlightKey = `${prefix}:${queueName}:drain-in-flight`
  const lockToken = `${process.pid}:${Date.now()}:${Math.random()}`
  let locked = false

  const refreshLock = async () => {
    if (
      locked &&
      !(await connection.eval(REFRESH_LOCK, 1, lockKey, lockToken, LOCK_TTL_MS))
    ) {
      throw new Error(
        `Lost the lock on the queue "${prefix}:${queueName}" while draining it`
      )
    }
  }

  const moveAndForget = async (jobs: QueuedEventJob[]) => {
    await move(jobs)
    await connection.hdel(inFlightKey, ...jobs.map((job) => job.sourceId))
    result.moved += jobs.length
  }

  try {
    await connection.connect()
    if (options.exclusive) {
      locked =
        (await connection.set(lockKey, lockToken, "PX", LOCK_TTL_MS, "NX")) ===
        "OK"
      if (!locked) {
        result.busy = true
        return result
      }
    }

    const inFlight = Object.values(await connection.hgetall(inFlightKey))
      .map((value): QueuedEventJob => {
        const job = JSON.parse(value)
        return { ...job, availableAt: new Date(job.availableAt) }
      })
      .sort((a, b) => a.position - b.position)
    for (let i = 0; i < inFlight.length; i += batchSize) {
      if (options.signal?.aborted) {
        return result
      }
      await refreshLock()
      const jobs = inFlight
        .slice(i, i + batchSize)
        .map((job) => ({ ...job, position: position++ }))
      await moveAndForget(jobs)
    }

    queue = new Queue(queueName, { prefix, connection })
    while (!options.signal?.aborted) {
      await refreshLock()
      const read = await queue.getJobs(
        states,
        0,
        perState - 1 + skipped.size,
        true
      )
      const candidates = read.filter(
        (job): job is Job => !!job?.id && !skipped.has(job.id)
      )
      const held = options.includeOrphanedActive
        ? await pipelined(connection, candidates, (pipeline, job) =>
            pipeline.exists(`${prefix}:${queueName}:${job.id}:lock`)
          )
        : []
      const batch = sortByAddedOrder(
        candidates.filter((job, index) => {
          if (held[index] === 1) {
            skipped.add(job.id!)
            result.skipped++
            return false
          }
          return true
        })
      )
      if (!batch.length) {
        if (held.some((value) => value === 1)) {
          continue
        }
        break
      }

      const now = Date.now()
      const scores = await pipelined(connection, batch, (pipeline, job) =>
        pipeline.zscore(queue!.keys.delayed, job.id!)
      )
      const queued = batch.map((job, index): QueuedEventJob => {
        const score = scores[index] as string | null
        const dueAt =
          score === null
            ? job.timestamp
            : Math.max(now, Math.floor(Number(score) / DELAYED_SCORE_SHIFT))
        const data = (job.data ?? {}) as JobData<unknown>
        const jobOptions: Record<string, unknown> = { ...job.opts }
        if (typeof jobOptions.jobId === "string") {
          jobOptions.jobId = jobOptions.jobId.replaceAll("|", ":")
        }
        return {
          sourceId: `${queueName}:${job.id}:${job.timestamp}`,
          name: job.name,
          data: data.data,
          metadata: data.metadata,
          options: jobOptions,
          attemptsMade: job.attemptsMade ?? 0,
          completedSubscriberIds: data.completedSubscriberIds ?? [],
          availableAt: new Date(dueAt),
          position: position + index,
        }
      })
      position += batch.length

      await connection.hset(
        inFlightKey,
        Object.fromEntries(
          queued.map((job) => [job.sourceId, JSON.stringify(job)])
        )
      )
      const removals = await Promise.allSettled(
        batch.map((job) => queue!.remove(job.id!))
      )
      const removed: QueuedEventJob[] = []
      const taken: QueuedEventJob[] = []
      let failure: unknown
      removals.forEach((removal, index) => {
        if (removal.status === "fulfilled" && removal.value === 1) {
          removed.push(queued[index])
          return
        }
        skipped.add(batch[index].id!)
        if (removal.status === "fulfilled") {
          // A worker holds the job: it stays with the worker.
          taken.push(queued[index])
        } else {
          // Whether it was removed is unknown, so the next drain moves it:
          // delivering it twice is better than losing it.
          failure ??= removal.reason
        }
      })
      if (taken.length) {
        await connection.hdel(inFlightKey, ...taken.map((job) => job.sourceId))
        result.skipped += taken.length
      }
      if (removed.length) {
        await moveAndForget(removed)
      }
      if (failure) {
        throw failure
      }
    }
  } finally {
    await queue?.close().catch(() => {})
    if (locked) {
      await connection.eval(RELEASE_LOCK, 1, lockKey, lockToken).catch(() => {})
    }
    connection.disconnect()
  }
  return result
}

async function pipelined<T>(
  connection: Redis,
  items: T[],
  command: (pipeline: ReturnType<Redis["pipeline"]>, item: T) => unknown
): Promise<unknown[]> {
  if (!items.length) {
    return []
  }
  const pipeline = connection.pipeline()
  items.forEach((item) => command(pipeline, item))
  const replies = (await pipeline.exec()) ?? []
  return replies.map(([error, value]) => {
    if (error) {
      throw error
    }
    return value
  })
}

/**
 * Oldest first. Jobs added in the same millisecond keep the order of their
 * generated ids, which increase, with custom ids after them in the order
 * BullMQ returned them.
 */
function sortByAddedOrder(jobs: Job[]) {
  return jobs
    .map((job, index) => {
      const numericId = Number(job.id)
      return {
        job,
        index,
        numericId: Number.isInteger(numericId) ? numericId : null,
      }
    })
    .sort(
      (a, b) =>
        a.job.timestamp - b.job.timestamp ||
        (a.numericId === null ? 1 : 0) - (b.numericId === null ? 1 : 0) ||
        (a.numericId ?? a.index) - (b.numericId ?? b.index)
    )
    .map(({ job }) => job)
}
