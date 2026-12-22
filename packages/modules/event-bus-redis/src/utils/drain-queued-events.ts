import { Job, JobType, Queue } from "bullmq"
import Redis, { RedisOptions } from "ioredis"
import { JobData } from "../types"

/**
 * A job left in this provider's queue: an event not delivered yet, with the
 * progress it had made.
 */
export type QueuedEventJob = {
  /**
   * The queue, the job id and when the job was added: unique across queues,
   * and across jobs that reused a custom `jobId`.
   */
  sourceId: string
  name: string
  data: unknown
  metadata?: Record<string, unknown>
  /**
   * The job's options, such as `attempts`, `backoff`, `priority` and `jobId`.
   * `jobId` is the one the event was emitted with: this provider stores it
   * with `:` replaced by `|`, which is reversed here.
   */
  options: Record<string, unknown>
  /**
   * Failed attempts so far.
   */
  attemptsMade: number
  completedSubscriberIds: string[]
  /**
   * When the job is due: when it was added for a waiting or prioritized job,
   * so the jobs keep their order, or the end of its delay or backoff for a
   * delayed one.
   */
  availableAt: Date
  /**
   * The job's place among all the jobs of the drain, in the order they were
   * added.
   */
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
   * Called with the jobs of a batch that `move` stored but that couldn't be
   * removed from the queue: a worker took them meanwhile, or the removal
   * failed. They stay in the queue, so their copies should be deleted. A
   * failed removal then fails the drain.
   */
  onNotRemoved?: (jobs: QueuedEventJob[]) => Promise<void>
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
  read: number
  /**
   * Jobs handed to `move` and removed from the queue.
   */
  moved: number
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
 * they were added, and removes each batch from the queue once `move` resolves.
 * If `move` throws, the batch stays queued. Used to move events to another
 * event bus when a project switches providers; workers processing the queue
 * meanwhile can take jobs that were already moved (see `onNotRemoved`).
 */
export async function drainQueuedEvents(
  options: DrainQueuedEventsOptions,
  move: (jobs: QueuedEventJob[]) => Promise<void>
): Promise<DrainQueuedEventsResult> {
  const queueName = options.queueName ?? "events-queue"
  const prefix = options.prefix ?? "RedisEventBusService"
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
  const perState = Math.max(
    1,
    Math.floor((options.batchSize ?? 500) / states.length)
  )
  const result: DrainQueuedEventsResult = { read: 0, moved: 0, busy: false }
  let position = 0
  // Jobs not read again: those a worker took or that failed to be removed,
  // which can come back to the queued states, and active jobs a worker holds.
  const skipped = new Set<string>()
  const lockKey = `${prefix}:${queueName}:drain-lock`
  const lockToken = `${process.pid}:${Date.now()}:${Math.random()}`
  let locked = false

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
    queue = new Queue(queueName, { prefix, connection })
    while (!options.signal?.aborted) {
      if (
        locked &&
        !(await connection.eval(
          REFRESH_LOCK,
          1,
          lockKey,
          lockToken,
          LOCK_TTL_MS
        ))
      ) {
        throw new Error(
          `Lost the lock on the queue "${prefix}:${queueName}" while draining it`
        )
      }
      const read = await queue.getJobs(
        states,
        0,
        perState - 1 + skipped.size,
        true
      )
      const candidates = read.filter(
        (job): job is Job => !!job?.id && !skipped.has(job.id)
      )
      const held = await Promise.all(
        candidates.map(
          async (job) =>
            !!options.includeOrphanedActive &&
            (await connection.exists(
              `${prefix}:${queueName}:${job.id}:lock`
            )) === 1
        )
      )
      const batch = sortByAddedOrder(
        candidates.filter((job, index) => {
          if (held[index]) {
            skipped.add(job.id!)
          }
          return !held[index]
        })
      )
      if (!batch.length) {
        if (held.some(Boolean)) {
          continue
        }
        break
      }

      const now = Date.now()
      const delayedKey = queue.keys.delayed
      const queued = await Promise.all(
        batch.map(async (job, index): Promise<QueuedEventJob> => {
          const score = await connection.zscore(delayedKey, job.id!)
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
      )
      position += batch.length

      await move(queued)
      result.read += batch.length
      const removals = await Promise.allSettled(
        batch.map((job) => queue!.remove(job.id!))
      )
      const left: QueuedEventJob[] = []
      removals.forEach((removal, index) => {
        if (removal.status !== "fulfilled" || removal.value !== 1) {
          skipped.add(batch[index].id!)
          left.push(queued[index])
        }
      })
      result.moved += batch.length - left.length
      if (left.length) {
        await options.onNotRemoved?.(left)
        const failed = removals.find(
          (removal): removal is PromiseRejectedResult =>
            removal.status === "rejected"
        )
        if (failed) {
          throw failed.reason
        }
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
