import { Logger } from "@medusajs/framework/types"
import { Queue, Worker } from "bullmq"
import { Redis } from "ioredis"
import RedisEventBusService from "../event-bus-redis"

jest.mock("bullmq")
jest.mock("ioredis")

const logger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as unknown as Logger

const dependencies = (eventBus?: unknown) => ({
  logger,
  eventBusRedisConnection: { disconnect: jest.fn() } as unknown as Redis,
  eventBusRedisQueueName: "events-queue",
  eventBusRedisQueueOptions: {},
  eventBusRedisWorkerOptions: {},
  eventBusRedisJobOptions: {},
  event_bus: eventBus,
})

const subscriber = { id: "sub", subscriber: jest.fn() }
const applicationEventBus = {
  eventToSubscribersMap: new Map([["order.placed", [subscriber]]]),
}

const drainBus = (
  eventBus: unknown = applicationEventBus,
  workerMode = "shared"
) =>
  new RedisEventBusService(
    dependencies(eventBus) as any,
    { redisUrl: "redis://localhost:6379", drainOnly: true },
    { scope: "internal", worker_mode: workerMode } as any
  )

const counts = (value: Record<string, number>) =>
  jest
    .mocked(Queue.prototype.getJobCounts)
    .mockResolvedValue(value as Record<string, number>)

describe("RedisEventBusService in drain mode", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(Worker.prototype.run).mockResolvedValue(undefined)
    counts({ wait: 0, prioritized: 0, delayed: 0, active: 0 })
  })

  it("delivers its queue with the subscribers of the application's event bus", async () => {
    const bus = drainBus()
    expect(bus.eventToSubscribersMap.size).toBe(0)

    await bus.__hooks.onApplicationStart()

    expect(Worker.prototype.run).toHaveBeenCalled()
    expect(bus.eventToSubscribersMap).toBe(
      applicationEventBus.eventToSubscribersMap
    )
    await bus.__hooks.onApplicationPrepareShutdown()
  })

  it("logs what's left in the queue, and once that it's empty", async () => {
    jest.useFakeTimers()
    try {
      counts({ wait: 2, prioritized: 1, delayed: 3, active: 1 })
      const bus = drainBus()

      await bus.__hooks.onApplicationStart()
      await jest.advanceTimersByTimeAsync(0)
      expect(logger.info).toHaveBeenCalledWith(
        "The Redis event bus has 7 events left to deliver (3 waiting, 3 delayed, 1 active)."
      )

      counts({ wait: 0, prioritized: 0, delayed: 0, active: 0 })
      await jest.advanceTimersByTimeAsync(60_000)
      await jest.advanceTimersByTimeAsync(60_000)
      const drained = jest
        .mocked(logger.info)
        .mock.calls.filter(([message]) =>
          message.includes("delivered every event")
        )
      expect(drained).toHaveLength(1)

      await bus.__hooks.onApplicationPrepareShutdown()
    } finally {
      jest.useRealTimers()
    }
  })

  it("stops the worker after the drain's window, 10 minutes by default", async () => {
    jest.useFakeTimers()
    try {
      const bus = drainBus()
      await bus.__hooks.onApplicationStart()

      await jest.advanceTimersByTimeAsync(10 * 60_000 - 1)
      expect(Worker.prototype.close).not.toHaveBeenCalled()

      counts({ wait: 1, prioritized: 0, delayed: 2, active: 0 })
      await jest.advanceTimersByTimeAsync(1)
      expect(Worker.prototype.close).toHaveBeenCalledTimes(1)
      expect(logger.warn).toHaveBeenCalledWith(
        "The Redis event bus stopped draining its queue after 10 minutes, with 3 events left (1 waiting, 2 delayed). They stay in Redis."
      )

      jest.mocked(Queue.prototype.getJobCounts).mockClear()
      await jest.advanceTimersByTimeAsync(5 * 60_000)
      expect(Queue.prototype.getJobCounts).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it("stops the worker after a custom window", async () => {
    jest.useFakeTimers()
    try {
      const bus = new RedisEventBusService(
        dependencies(applicationEventBus) as any,
        {
          redisUrl: "redis://localhost:6379",
          drainOnly: { durationMs: 60_000 },
        },
        { scope: "internal", worker_mode: "worker" } as any
      )
      await bus.__hooks.onApplicationStart()

      await jest.advanceTimersByTimeAsync(60_000)
      expect(Worker.prototype.close).toHaveBeenCalledTimes(1)
      expect(logger.info).toHaveBeenCalledWith(
        "The Redis event bus stopped draining its queue after 1 minute, with every event delivered."
      )
    } finally {
      jest.useRealTimers()
    }
  })

  it("starts no worker in server mode", async () => {
    const bus = drainBus(applicationEventBus, "server")

    await bus.__hooks.onApplicationStart()

    expect(Worker).not.toHaveBeenCalled()
    expect(Queue.prototype.getJobCounts).not.toHaveBeenCalled()
  })

  it.each([
    ["no event bus", null],
    ["an event bus that doesn't expose its subscribers", { emit: jest.fn() }],
  ])("warns and delivers nothing with %s", async (_, eventBus) => {
    const bus = drainBus(eventBus)

    await bus.__hooks.onApplicationStart()

    expect(Worker.prototype.run).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("can't drain its queue")
    )
  })

  it("warns and delivers nothing when it is the application's event bus", async () => {
    const deps = dependencies()
    const bus = new RedisEventBusService(
      deps as any,
      { redisUrl: "redis://localhost:6379", drainOnly: true },
      { scope: "internal" } as any
    )
    deps.event_bus = bus

    await bus.__hooks.onApplicationStart()

    expect(Worker.prototype.run).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
  })
})
