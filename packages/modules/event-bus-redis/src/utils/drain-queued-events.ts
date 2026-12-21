import { Job, JobType, Queue } from "bullmq"
import Redis from "ioredis"
import { JobData } from "../types"

/**
 * A job left in this provider's queue: an event not delivered yet, with the
 * progress it had made.
 */
export type QueuedEventJob = {
  /**
   * The queue and the job id, unique across queues.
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
}

export type DrainQueuedEventsOptions = {
  /**
   * The Redis the queue is in.
   */
  redisUrl: string
  /**
   * @defaultValue "events-queue"
   */
  queueName?: string
  /**
   * @defaultValue "RedisEventBusService"
   */
  prefix?: string
  /**
   * @defaultValue 500
   */
  batchSize?: number
}

// A paused queue keeps its jobs in "wait".
const QUEUED_STATES: JobType[] = ["wait", "prioritized", "delayed"]
// BullMQ keeps a delayed job's due time in its score, shifted by 12 bits.
const DELAYED_SCORE_SHIFT = 0x1000

/**
 * Hands the jobs still queued (waiting, prioritized and delayed, not
 * active, completed or failed) to `move`, a batch at a time and in the order
 * they were added, and removes each batch from the queue once `move` resolves.
 * If `move` throws, the batch stays queued. Used to move events to another
 * event bus when a project switches providers; nothing may process the queue
 * meanwhile. Returns how many jobs were moved and removed.
 */
export async function drainQueuedEvents(
  options: DrainQueuedEventsOptions,
  move: (jobs: QueuedEventJob[]) => Promise<void>
): Promise<number> {
  const queueName = options.queueName ?? "events-queue"
  const connection = new Redis(options.redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  })
  await connection.connect()
  const queue = new Queue(queueName, {
    prefix: options.prefix ?? "RedisEventBusService",
    connection,
  })
  const batchSize = options.batchSize ?? 500
  let moved = 0
  const seen = new Set<string>()

  try {
    while (true) {
      const jobs = (
        await queue.getJobs(QUEUED_STATES, 0, batchSize - 1, true)
      ).filter((job): job is Job => !!job?.id)
      const batch = jobs.filter((job) => !seen.has(job.id!))
      // A job that could not be removed would be read again forever.
      if (!batch.length) {
        break
      }
      batch.forEach((job) => seen.add(job.id!))
      batch.sort(byAddedOrder)

      const now = Date.now()
      const queued = await Promise.all(
        batch.map(async (job) => {
          const score = await connection.zscore(queue.keys.delayed, job.id!)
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
            sourceId: `${queueName}:${job.id}`,
            name: job.name,
            data: data.data,
            metadata: data.metadata,
            options: jobOptions,
            attemptsMade: job.attemptsMade ?? 0,
            completedSubscriberIds: data.completedSubscriberIds ?? [],
            availableAt: new Date(dueAt),
          }
        })
      )

      await move(queued)
      const removed = await Promise.all(
        batch.map((job) => queue.remove(job.id!))
      )
      moved += removed.filter((code) => code === 1).length
    }
  } finally {
    await queue.close()
    connection.disconnect()
  }
  return moved
}

/**
 * Jobs added in the same millisecond keep the order of their generated ids,
 * which increase.
 */
function byAddedOrder(a: Job, b: Job) {
  if (a.timestamp !== b.timestamp) {
    return a.timestamp - b.timestamp
  }
  const [idA, idB] = [Number(a.id), Number(b.id)]
  return Number.isInteger(idA) && Number.isInteger(idB) ? idA - idB : 0
}
