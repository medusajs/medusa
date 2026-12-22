import { startRedisEventBusSweeper } from "../redis-event-bus-sweeper"
import CloudModuleService from "../service"

const sweeper = { stop: jest.fn() }
const sweepQueuedEvents = jest.fn((..._args: unknown[]) => sweeper)

jest.mock("@medusajs/event-bus-redis", () => ({
  sweepQueuedEvents: (...args: unknown[]) => sweepQueuedEvents(...args),
}))

const logger = { info: jest.fn(), warn: jest.fn() } as any
const postgresEventBus = {
  importMessages: jest.fn(),
  deleteImportedMessages: jest.fn(),
}
const configWith = (workerMode?: string) =>
  ({ projectConfig: { workerMode } }) as any

describe("startRedisEventBusSweeper", () => {
  const savedEnv = { ...process.env }

  beforeEach(() => {
    sweepQueuedEvents.mockClear()
    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = "redis://cloud-redis:6379"
  })

  afterAll(() => {
    process.env = savedEnv
  })

  it("sweeps the Redis event bus queue of REDIS_URL into the Postgres event bus on a Cloud worker", async () => {
    for (const workerMode of [undefined, "shared", "worker"]) {
      await expect(
        startRedisEventBusSweeper({
          logger,
          configModule: configWith(workerMode),
          eventBus: postgresEventBus,
        })
      ).resolves.toBe(sweeper)
    }

    expect(sweepQueuedEvents).toHaveBeenCalledTimes(3)
    expect(sweepQueuedEvents).toHaveBeenCalledWith(
      { redisUrl: "redis://cloud-redis:6379", logger },
      postgresEventBus
    )
  })

  it.each([
    ["outside Medusa Cloud", () => delete process.env.EXECUTION_CONTEXT, {}],
    ["without Redis", () => delete process.env.REDIS_URL, {}],
    ["on a server instance", () => {}, { configModule: configWith("server") }],
    [
      "when the event bus isn't the Postgres one",
      () => {},
      { eventBus: { emit: jest.fn() } },
    ],
    [
      "for a lazily loaded module's stand-in",
      () => {},
      { eventBus: new Proxy({}, { get: () => async () => {} }) },
    ],
  ])("doesn't sweep %s", async (_, arrange, overrides) => {
    arrange()

    await expect(
      startRedisEventBusSweeper({
        logger,
        configModule: configWith("shared"),
        eventBus: postgresEventBus,
        ...overrides,
      })
    ).resolves.toBeUndefined()
    expect(sweepQueuedEvents).not.toHaveBeenCalled()
  })
})

describe("CloudModuleService hooks", () => {
  const savedEnv = { ...process.env }

  afterAll(() => {
    process.env = savedEnv
  })

  it("starts the sweeper at application start and stops it at shutdown", async () => {
    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = "redis://cloud-redis:6379"
    sweepQueuedEvents.mockClear()
    sweeper.stop.mockClear()
    const service = new CloudModuleService(
      {
        logger,
        configModule: configWith("worker"),
        event_bus: postgresEventBus,
      } as any,
      {}
    )

    await service.__hooks.onApplicationStart()
    await service.__hooks.onApplicationPrepareShutdown()

    expect(sweepQueuedEvents).toHaveBeenCalledTimes(1)
    expect(sweeper.stop).toHaveBeenCalled()
  })
})
