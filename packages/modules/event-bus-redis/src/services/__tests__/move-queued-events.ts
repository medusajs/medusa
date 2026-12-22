import { Logger } from "@medusajs/framework/types"
import { Worker } from "bullmq"
import { Redis } from "ioredis"
import { sweepQueuedEvents } from "../../utils/sweep-queued-events"
import RedisEventBusService from "../event-bus-redis"

jest.mock("bullmq")
jest.mock("ioredis")
jest.mock("../../utils/sweep-queued-events")

const sweeper = { stop: jest.fn() }
const sweepMock = jest.mocked(sweepQueuedEvents)

const logger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as unknown as Logger

const target = {
  importMessages: jest.fn().mockResolvedValue(1),
  deleteImportedMessages: jest.fn().mockResolvedValue(1),
}

const dependencies = (eventBus?: unknown) => ({
  logger,
  eventBusRedisConnection: { disconnect: jest.fn() } as unknown as Redis,
  eventBusRedisQueueName: "events-queue",
  eventBusRedisQueueOptions: {},
  eventBusRedisWorkerOptions: {},
  eventBusRedisJobOptions: {},
  event_bus: eventBus,
})

const options = {
  redisUrl: "redis://localhost:6379",
  moveQueuedEvents: true,
}

describe("RedisEventBusService moving its queued events", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    sweepMock.mockReturnValue(sweeper)
  })

  it("starts no worker", () => {
    new RedisEventBusService(dependencies(target) as any, options, {
      scope: "internal",
    } as any)

    expect(Worker).not.toHaveBeenCalled()
  })

  it("moves them to the application's event bus at start, and stops at shutdown", async () => {
    const eventBus = new RedisEventBusService(
      dependencies(target) as any,
      {
        ...options,
        redisOptions: { tls: {} },
        moveQueuedEvents: { intervalMs: 1000, windowMs: 5000 },
      },
      { scope: "internal" } as any
    )

    await eventBus.__hooks.onApplicationStart()

    expect(sweepMock).toHaveBeenCalledWith(
      {
        intervalMs: 1000,
        windowMs: 5000,
        redisUrl: "redis://localhost:6379",
        redisOptions: { tls: {} },
        queueName: "events-queue",
        prefix: "RedisEventBusService",
        logger,
      },
      expect.any(Object)
    )
    const moveTo = sweepMock.mock.calls[0][1]
    await moveTo.importMessages([{ sourceId: "a" } as any])
    await moveTo.deleteImportedMessages(["a"])
    expect(target.importMessages).toHaveBeenCalledWith([{ sourceId: "a" }])
    expect(target.deleteImportedMessages).toHaveBeenCalledWith(["a"])

    await eventBus.__hooks.onApplicationPrepareShutdown()
    expect(sweeper.stop).toHaveBeenCalled()
  })

  it("doesn't move them in server mode", async () => {
    const eventBus = new RedisEventBusService(
      dependencies(target) as any,
      options,
      { scope: "internal", worker_mode: "server" } as any
    )

    await eventBus.__hooks.onApplicationStart()

    expect(sweepMock).not.toHaveBeenCalled()
  })

  it.each([
    ["no event bus", undefined],
    ["an event bus that doesn't import events", { emit: jest.fn() }],
  ])("warns and moves nothing with %s", async (_, eventBus) => {
    const service = new RedisEventBusService(
      dependencies(eventBus) as any,
      options,
      { scope: "internal" } as any
    )

    await service.__hooks.onApplicationStart()

    expect(sweepMock).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("can't move its queued events")
    )
  })

  it("warns and moves nothing when it is the application's event bus", async () => {
    const deps = dependencies()
    const service = new RedisEventBusService(deps as any, options, {
      scope: "internal",
    } as any)
    deps.event_bus = service

    await service.__hooks.onApplicationStart()

    expect(sweepMock).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
  })
})
