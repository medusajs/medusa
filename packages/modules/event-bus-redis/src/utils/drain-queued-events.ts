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
}

// A paused queue keeps its jobs in "wait".
const QUEUED_STATES: JobType[] = ["wait", "prioritized", "delayed"]
// BullMQ keeps a delayed job's due time in its score, shifted by 12 bits.
const DELAYED_SCORE_SHIFT = 0x1000
const CONNECT_ATTEMPTS = 3

/**
 * Hands the jobs still queued (waiting, prioritized and delayed, not
 * active, completed or failed) to `move`, a batch at a time and in the order
 * they were added, and removes each batch from the queue once `move` resolves.
 * If `move` throws, the batch stays queued. Used to move events to another
 * event bus when a project switches providers; workers processing the queue
 * meanwhile can take jobs that were already moved (see `onNotRemoved`).
 * Returns how many jobs were moved and removed.
 */
export async function drainQueuedEvents(
  options: DrainQueuedEventsOptions,
  move: (jobs: QueuedEventJob[]) => Promise<void>
): Promise<number> {
  const queueName = options.queueName ?? "events-queue"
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
    Math.floor((options.batchSize ?? 500) / QUEUED_STATES.length)
  )
  let moved = 0
  let position = 0
  // A job that a worker took or that failed to be removed can come back to
  // the queued states; it is not read again.
  const notRemoved = new Set<string>()

  try {
    await connection.connect()
    queue = new Queue(queueName, {
      prefix: options.prefix ?? "RedisEventBusService",
      connection,
    })
    while (true) {
      const read = await queue.getJobs(
        QUEUED_STATES,
        0,
        perState - 1 + notRemoved.size,
        true
      )
      const batch = sortByAddedOrder(
        read.filter((job): job is Job => !!job?.id && !notRemoved.has(job.id))
      )
      if (!batch.length) {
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
      const removals = await Promise.allSettled(
        batch.map((job) => queue!.remove(job.id!))
      )
      const left: QueuedEventJob[] = []
      removals.forEach((removal, index) => {
        if (removal.status !== "fulfilled" || removal.value !== 1) {
          notRemoved.add(batch[index].id!)
          left.push(queued[index])
        }
      })
      moved += batch.length - left.length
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
    connection.disconnect()
  }
  return moved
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
