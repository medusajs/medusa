import { Logger } from "@medusajs/framework/types"
import { Queue, Worker } from "bullmq"
import { Redis } from "ioredis"
import RedisEventBusService from "../event-bus-redis"

jest.mock("bullmq")
jest.mock("ioredis")

const loggerMock = {
  info: jest.fn().mockImplementation(console.log),
  warn: jest.fn().mockImplementation(console.warn),
  error: jest.fn().mockImplementation(console.error),
} as unknown as Logger

const pipelineMock = {
  rpush: jest.fn(),
  expire: jest.fn(),
  pexpire: jest.fn(),
  del: jest.fn(),
  exec: jest.fn().mockResolvedValue([]),
}

const redisMock = {
  del: () => jest.fn(),
  rpush: () => jest.fn(),
  lrange: () => jest.fn(),
  disconnect: () => jest.fn(),
  expire: () => jest.fn(),
  unlink: () => jest.fn(),
  pipeline: jest.fn(() => pipelineMock),
  multi: jest.fn(() => pipelineMock),
} as unknown as Redis

const moduleDeps = {
  logger: loggerMock,
  eventBusRedisConnection: redisMock,
  eventBusRedisQueueName: "events-queue",
  eventBusRedisQueueOptions: {},
  eventBusRedisWorkerOptions: {},
  eventBusRedisJobOptions: {},
}

const moduleDeclaration = { scope: "internal" } as any

describe("RedisEventBusService", () => {
  let eventBus: RedisEventBusService
  let queue
  let redis

  describe("constructor", () => {
    beforeEach(async () => {
      jest.clearAllMocks()

      eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)
    })

    it("Creates a queue + worker", () => {
      expect(Queue).toHaveBeenCalledTimes(1)
      expect(Queue).toHaveBeenCalledWith("events-queue", {
        connection: expect.any(Object),
        prefix: "RedisEventBusService",
      })

      expect(Worker).toHaveBeenCalledTimes(1)
      expect(Worker).toHaveBeenCalledWith(
        "events-queue",
        expect.any(Function),
        {
          connection: expect.any(Object),
          prefix: "RedisEventBusService",
          autorun: false,
        }
      )
    })

    it("Throws on isolated module declaration", () => {
      try {
        eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)
      } catch (error) {
        expect(error.message).toEqual(
          "At the moment this module can only be used with shared resources"
        )
      }
    })
  })

  describe("emit", () => {
    describe("Successfully emits events", () => {
      beforeEach(async () => {
        jest.clearAllMocks()

        eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()
        redis = (eventBus as any).eventBusRedisConnection_
      })

      it("should add job to queue with default options", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([
          {
            name: "eventName",
            data: {
              hi: "1234",
            },
          },
        ])

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 100,
            },
          },
        ])
      })

      it("should replace colons in custom job ids", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([{ name: "eventName", data: { hi: "1234" } }], {
          jobId: "order:123:placed:now",
        })

        expect(queue.addBulk).toHaveBeenCalledWith([
          expect.objectContaining({
            opts: expect.objectContaining({ jobId: "order|123|placed|now" }),
          }),
        ])
      })

      it("should pass the deprecated debounce option as deduplication", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([{ name: "eventName", data: { hi: "1234" } }], {
          debounce: { id: "order-123", ttl: 1000 },
        })

        const [[jobs]] = queue.addBulk.mock.calls
        expect(jobs[0].opts.deduplication).toEqual({
          id: "order-123",
          ttl: 1000,
        })
        expect(jobs[0].opts).not.toHaveProperty("debounce")
      })

      it("should not pass the ordering key to BullMQ", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
              options: { orderingKey: "prod_1" },
            },
          ],
          { orderingKey: "prod_2", priority: 5 }
        )

        const [[jobs]] = queue.addBulk.mock.calls
        expect(jobs[0].opts).not.toHaveProperty("orderingKey")
        expect(jobs[0].opts.priority).toEqual(5)
      })

      it("should warn once that it ignores the ordering key", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())
        const warn = loggerMock.warn as jest.Mock
        warn.mockClear()

        await eventBus.emit({ name: "eventName", data: {} })
        await eventBus.emit(
          { name: "eventName", data: {} },
          { orderingKey: "prod_1" }
        )
        await eventBus.emit(
          { name: "eventName", data: {} },
          { orderingKey: "prod_2" }
        )

        const warnings = warn.mock.calls.filter(([message]) =>
          String(message).includes("orderingKey")
        )
        expect(warnings).toHaveLength(1)
      })

      it("should not pass the ordering key of released grouped events to BullMQ", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        redis.lrange = jest.fn().mockResolvedValue([
          JSON.stringify({
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { eventGroupId: "group" } },
            opts: { orderingKey: "prod_1" },
          }),
        ])
        redis.unlink = jest.fn()

        await eventBus.releaseGroupedEvents("group")

        const [[jobs]] = queue.addBulk.mock.calls
        expect(jobs[0].opts).not.toHaveProperty("orderingKey")
      })

      it("should replace colons in custom job ids of released grouped events", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        redis.lrange = jest.fn().mockResolvedValue([
          JSON.stringify({
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { eventGroupId: "group" } },
            opts: { jobId: "order:123" },
          }),
        ])
        redis.unlink = jest.fn()

        await eventBus.releaseGroupedEvents("group")

        expect(queue.addBulk).toHaveBeenCalledWith([
          expect.objectContaining({
            opts: { jobId: "order|123" },
          }),
        ])
      })

      it("should add job to queue with custom options passed directly upon emitting", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([{ name: "eventName", data: { hi: "1234" } }], {
          attempts: 3,
          backoff: 5000,
          delay: 1000,
        })

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 3,
              backoff: 5000,
              delay: 1000,
              removeOnComplete: true,
              priority: 100,
            },
          },
        ])
      })

      it("should add job to queue with module job options", async () => {
        eventBus = new RedisEventBusService(
          {
            ...moduleDeps,
            eventBusRedisJobOptions: {
              removeOnComplete: { age: 5 },
              attempts: 7,
            },
          },
          {},
          moduleDeclaration
        )

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { attempts: 3, backoff: 5000, delay: 1000 }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 3,
              backoff: 5000,
              delay: 1000,
              removeOnComplete: {
                age: 5,
              },
              priority: 100,
            },
          },
        ])
      })

      it("should add job to queue with default, local, and global options merged", async () => {
        eventBus = new RedisEventBusService(
          {
            ...moduleDeps,
            eventBusRedisJobOptions: {
              removeOnComplete: 5,
            },
          },
          {},
          moduleDeclaration
        )

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          {
            name: "eventName",
            data: { hi: "1234" },
          },
          { delay: 1000 }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: 5,
              delay: 1000,
              priority: 100,
            },
          },
        ])
      })

      it("should successfully group events", async () => {
        const options = { delay: 1000 }
        const event = {
          name: "eventName",
          data: { hi: "1234" },
          metadata: { eventGroupId: "test-group-1" },
        }

        await eventBus.emit(event, options)

        expect(queue.addBulk).toHaveBeenCalledTimes(0)
        expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
        expect(pipelineMock.rpush).toHaveBeenCalledWith(
          "staging:test-group-1",
          expect.any(String)
        )
        expect(pipelineMock.expire).toHaveBeenCalledWith(
          "staging:test-group-1",
          600
        )
        expect(pipelineMock.exec).toHaveBeenCalledTimes(1)

        const stagedEvent = JSON.parse(pipelineMock.rpush.mock.calls[0][1])
        expect(stagedEvent.data.metadata).toEqual(
          expect.objectContaining({
            eventGroupId: "test-group-1",
            created_at: expect.any(String),
          })
        )
        expect(stagedEvent.data.metadata.published_at).toBeUndefined()
      })

      it("should successfully group, release and clear events", async () => {
        const options = { delay: 1000 }
        const events = [
          {
            name: "grouped-event-1",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-1" },
          },
          {
            name: "ungrouped-event-2",
            data: { hi: "1234" },
          },
          {
            name: "grouped-event-2",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-2" },
          },
          {
            name: "grouped-event-3",
            data: { hi: "1235" },
            metadata: { eventGroupId: "test-group-2" },
          },
        ]

        eventBus.subscribe("ungrouped-event-2", () => Promise.resolve())
        eventBus.subscribe("grouped-event-1", () => Promise.resolve())
        eventBus.subscribe("grouped-event-2", () => Promise.resolve())
        eventBus.subscribe("grouped-event-3", () => Promise.resolve())

        redis.unlink = jest.fn()

        await eventBus.emit(events, options)

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(pipelineMock.rpush).toHaveBeenCalledTimes(2)
        expect(redis.unlink).not.toHaveBeenCalled()

        const [testGroup1Event] = (eventBus as any).buildEvents(
          [events[0]],
          options
        )
        const [testGroup2Event] = (eventBus as any).buildEvents(
          [events[2]],
          options
        )
        const [testGroup2Event2] = (eventBus as any).buildEvents(
          [events[3]],
          options
        )

        const stagedGroup1Event = pipelineMock.rpush.mock.calls.find(
          (call) => call[0] === "staging:test-group-1"
        )![1]
        const stagedGroup2Events = pipelineMock.rpush.mock.calls
          .filter((call) => call[0] === "staging:test-group-2")
          .flatMap((call) => call.slice(1))

        redis.lrange = jest.fn((key) => {
          if (key === "staging:test-group-1") {
            return Promise.resolve([stagedGroup1Event])
          }

          if (key === "staging:test-group-2") {
            return Promise.resolve(stagedGroup2Events)
          }

          return
        })

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        await eventBus.releaseGroupedEvents("test-group-1")

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          expect.objectContaining({
            name: testGroup1Event.name,
            data: {
              data: testGroup1Event.data.data,
              metadata: expect.objectContaining({
                eventGroupId: "test-group-1",
                created_at: expect.any(String),
                published_at: expect.any(Date),
              }),
            },
            opts: testGroup1Event.opts,
          }),
        ])
        expect(redis.unlink).toHaveBeenCalledTimes(1)
        expect(redis.unlink).toHaveBeenCalledWith("staging:test-group-1")

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()
        redis.unlink = jest.fn()

        await eventBus.releaseGroupedEvents("test-group-2")

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          expect.objectContaining({
            name: testGroup2Event.name,
            data: {
              data: testGroup2Event.data.data,
              metadata: expect.objectContaining({
                eventGroupId: "test-group-2",
                created_at: expect.any(String),
                published_at: expect.any(Date),
              }),
            },
            opts: testGroup2Event.opts,
          }),
          expect.objectContaining({
            name: testGroup2Event2.name,
            data: {
              data: testGroup2Event2.data.data,
              metadata: expect.objectContaining({
                eventGroupId: "test-group-2",
                created_at: expect.any(String),
                published_at: expect.any(Date),
              }),
            },
            opts: testGroup2Event2.opts,
          }),
        ])
        expect(redis.unlink).toHaveBeenCalledTimes(1)
        expect(redis.unlink).toHaveBeenCalledWith("staging:test-group-2")
      })
    })

    describe("Priority levels", () => {
      beforeEach(async () => {
        jest.clearAllMocks()

        eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()
        redis = (eventBus as any).eventBusRedisConnection_
      })

      it("should add job to queue with default priority (100) for normal events", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([
          {
            name: "eventName",
            data: { hi: "1234" },
          },
        ])

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 100,
            },
          },
        ])
      })

      it("should add job to queue with lowest priority (2097151) for internal events", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { internal: true }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 2097151,
              internal: true,
            },
          },
        ])
      })

      it("should add job to queue with custom priority override at emit time", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { priority: 50 }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 50,
            },
          },
        ])
      })

      it("should add job to queue with custom priority via module job options", async () => {
        eventBus = new RedisEventBusService(
          {
            ...moduleDeps,
            eventBusRedisJobOptions: {
              priority: 200,
            },
          },
          {},
          moduleDeclaration
        )

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit([
          {
            name: "eventName",
            data: { hi: "1234" },
          },
        ])

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 200,
            },
          },
        ])
      })

      it("should override module priority with emit options priority", async () => {
        eventBus = new RedisEventBusService(
          {
            ...moduleDeps,
            eventBusRedisJobOptions: {
              priority: 200,
            },
          },
          {},
          moduleDeclaration
        )

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { priority: 25 }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 25,
            },
          },
        ])
      })

      it("should allow module priority to override internal flag default", async () => {
        eventBus = new RedisEventBusService(
          {
            ...moduleDeps,
            eventBusRedisJobOptions: {
              priority: 200,
            },
          },
          {},
          moduleDeclaration
        )

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()

        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { internal: true }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 200,
              internal: true,
            },
          },
        ])
      })

      it("should allow explicit priority to override internal flag default", async () => {
        eventBus.subscribe("eventName", () => Promise.resolve())

        await eventBus.emit(
          [
            {
              name: "eventName",
              data: { hi: "1234" },
            },
          ],
          { internal: true, priority: 50 }
        )

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).toHaveBeenCalledWith([
          {
            name: "eventName",
            data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
            opts: {
              attempts: 1,
              removeOnComplete: true,
              priority: 50,
              internal: true,
            },
          },
        ])
      })

      describe("Message-level options", () => {
        it("should allow message-level priority to override emit-level priority", async () => {
          eventBus.subscribe("eventName", () => Promise.resolve())

          await eventBus.emit(
            [
              {
                name: "eventName",
                data: { hi: "1234" },
                options: { priority: 10 },
              },
            ],
            { priority: 100 }
          )

          expect(queue.addBulk).toHaveBeenCalledTimes(1)
          expect(queue.addBulk).toHaveBeenCalledWith([
            {
              name: "eventName",
              data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 10,
              },
            },
          ])
        })

        it("should allow different priorities per message in same emit call", async () => {
          eventBus.subscribe("eventName1", () => Promise.resolve())
          eventBus.subscribe("eventName2", () => Promise.resolve())
          eventBus.subscribe("eventName3", () => Promise.resolve())

          await eventBus.emit(
            [
              {
                name: "eventName1",
                data: { id: "1" },
                options: { priority: 10 },
              },
              {
                name: "eventName2",
                data: { id: "2" },
                options: { priority: 50 },
              },
              {
                name: "eventName3",
                data: { id: "3" },
                // No options - should use emit-level priority
              },
            ],
            { priority: 200 }
          )

          expect(queue.addBulk).toHaveBeenCalledTimes(1)
          expect(queue.addBulk).toHaveBeenCalledWith([
            {
              name: "eventName1",
              data: { data: { id: "1" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 10,
              },
            },
            {
              name: "eventName2",
              data: { data: { id: "2" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 50,
              },
            },
            {
              name: "eventName3",
              data: { data: { id: "3" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 200,
              },
            },
          ])
        })

        it("should allow message-level priority to override module-level priority", async () => {
          eventBus = new RedisEventBusService(
            {
              ...moduleDeps,
              eventBusRedisJobOptions: {
                priority: 300,
              },
            },
            {},
            moduleDeclaration
          )

          queue = (eventBus as any).queue_
          queue.addBulk = jest.fn()

          eventBus.subscribe("eventName", () => Promise.resolve())

          await eventBus.emit([
            {
              name: "eventName",
              data: { hi: "1234" },
              options: { priority: 5 },
            },
          ])

          expect(queue.addBulk).toHaveBeenCalledTimes(1)
          expect(queue.addBulk).toHaveBeenCalledWith([
            {
              name: "eventName",
              data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 5,
              },
            },
          ])
        })

        it("should allow message-level priority to override internal flag", async () => {
          eventBus.subscribe("eventName", () => Promise.resolve())

          await eventBus.emit(
            [
              {
                name: "eventName",
                data: { hi: "1234" },
                options: { priority: 15 },
              },
            ],
            { internal: true }
          )

          expect(queue.addBulk).toHaveBeenCalledTimes(1)
          expect(queue.addBulk).toHaveBeenCalledWith([
            {
              name: "eventName",
              data: { data: { hi: "1234" }, metadata: { created_at: expect.any(Date), published_at: expect.any(Date) } },
              opts: {
                attempts: 1,
                removeOnComplete: true,
                priority: 15,
                internal: true,
              },
            },
          ])
        })
      })

      describe("Grouped events priority", () => {
        it("should stage grouped events with default priority (100)", async () => {
          const event = {
            name: "grouped-event",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-priority" },
          }

          await eventBus.emit(event)

          expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
          const calledWith = pipelineMock.rpush.mock.calls[0]
          const stagedEvent = JSON.parse(calledWith[1])

          expect(stagedEvent.opts.priority).toBe(100)
        })

        it("should stage grouped events with lowest priority (2097151) for internal events", async () => {
          const event = {
            name: "grouped-event",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-priority" },
          }

          await eventBus.emit(event, { internal: true })

          expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
          const calledWith = pipelineMock.rpush.mock.calls[0]
          const stagedEvent = JSON.parse(calledWith[1])

          expect(stagedEvent.opts.priority).toBe(2097151)
          expect(stagedEvent.opts.internal).toBe(true)
        })

        it("should stage grouped events with custom priority", async () => {
          const event = {
            name: "grouped-event",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-priority" },
          }

          await eventBus.emit(event, { priority: 50 })

          expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
          const calledWith = pipelineMock.rpush.mock.calls[0]
          const stagedEvent = JSON.parse(calledWith[1])

          expect(stagedEvent.opts.priority).toBe(50)
        })

        it("should preserve priority when releasing grouped events", async () => {
          const event = {
            name: "grouped-event",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-priority" },
          }

          eventBus.subscribe("grouped-event", () => Promise.resolve())

          await eventBus.emit(event, { priority: 75 })

          const stagedEvent = pipelineMock.rpush.mock.calls.find(
            (call) => call[0] === "staging:test-group-priority"
          )![1]
          const builtEvent = JSON.parse(stagedEvent)

          redis.lrange = jest.fn((key) => {
            if (key === "staging:test-group-priority") {
              return Promise.resolve([stagedEvent])
            }
            return Promise.resolve([])
          })
          redis.unlink = jest.fn()

          await eventBus.releaseGroupedEvents("test-group-priority")

          expect(queue.addBulk).toHaveBeenCalledTimes(1)
          expect(queue.addBulk).toHaveBeenCalledWith([
            expect.objectContaining({
              name: builtEvent.name,
              data: {
                data: builtEvent.data.data,
                metadata: expect.objectContaining({
                  eventGroupId: "test-group-priority",
                  created_at: expect.any(String),
                  published_at: expect.any(Date),
                }),
              },
              opts: builtEvent.opts,
            }),
          ])
          expect(builtEvent.opts.priority).toBe(75)
        })

        it("should stage grouped events with message-level priority overriding emit-level priority", async () => {
          const event = {
            name: "grouped-event",
            data: { hi: "1234" },
            metadata: { eventGroupId: "test-group-priority" },
            options: { priority: 20 },
          }

          await eventBus.emit(event, { priority: 100 })

          expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
          const calledWith = pipelineMock.rpush.mock.calls[0]
          const stagedEvent = JSON.parse(calledWith[1])

          expect(stagedEvent.opts.priority).toBe(20)
        })

        it("should allow different priorities per grouped message in same emit call", async () => {
          const events = [
            {
              name: "grouped-event-1",
              data: { id: "1" },
              metadata: { eventGroupId: "test-group-multi" },
              options: { priority: 10 },
            },
            {
              name: "grouped-event-2",
              data: { id: "2" },
              metadata: { eventGroupId: "test-group-multi" },
              options: { priority: 50 },
            },
            {
              name: "grouped-event-3",
              data: { id: "3" },
              metadata: { eventGroupId: "test-group-multi" },
              // No options - should use emit-level priority
            },
          ]

          await eventBus.emit(events, { priority: 200 })

          expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
          const calledWith = pipelineMock.rpush.mock.calls[0]

          // First argument is the key, rest are the events
          const stagedEvent1 = JSON.parse(calledWith[1])
          const stagedEvent2 = JSON.parse(calledWith[2])
          const stagedEvent3 = JSON.parse(calledWith[3])

          expect(stagedEvent1.opts.priority).toBe(10)
          expect(stagedEvent2.opts.priority).toBe(50)
          expect(stagedEvent3.opts.priority).toBe(200)
        })
      })
    })

    describe("Events without subscribers", () => {
      beforeEach(async () => {
        jest.clearAllMocks()

        eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)

        queue = (eventBus as any).queue_
        queue.addBulk = jest.fn()
        redis = (eventBus as any).eventBusRedisConnection_
      })

      it("should not add events to queue when there are no subscribers", async () => {
        await eventBus.emit([
          {
            name: "eventWithoutSubscribers",
            data: { test: "data" },
          },
        ])

        expect(queue.addBulk).not.toHaveBeenCalled()
      })

      it("should still call interceptors even when there are no subscribers", async () => {
        const callInterceptorsSpy = jest.spyOn(
          eventBus as any,
          "callInterceptors"
        )

        await eventBus.emit([
          {
            name: "eventWithoutSubscribers",
            data: { test: "data" },
          },
        ])

        expect(callInterceptorsSpy).toHaveBeenCalledTimes(1)
        expect(callInterceptorsSpy).toHaveBeenCalledWith(
          {
            name: "eventWithoutSubscribers",
            data: { test: "data" },
            metadata: {
              created_at: expect.any(Date),
            },
          },
          { isGrouped: false }
        )

        expect(queue.addBulk).not.toHaveBeenCalled()

        callInterceptorsSpy.mockRestore()
      })

      it("should add events to queue only for events with subscribers using wildcard", async () => {
        eventBus.subscribe("*", () => Promise.resolve())

        await eventBus.emit([
          {
            name: "anyEvent",
            data: { test: "data" },
          },
        ])

        expect(queue.addBulk).toHaveBeenCalledTimes(1)
      })

      it("should not add grouped events to queue when releasing if there are no subscribers", async () => {
        const options = { delay: 1000 }
        const event = {
          name: "grouped-event-no-sub",
          data: { hi: "1234" },
          metadata: { eventGroupId: "test-group-no-sub" },
        }

        await eventBus.emit(event, options)

        expect(pipelineMock.rpush).toHaveBeenCalledTimes(1)
        expect(queue.addBulk).not.toHaveBeenCalled()

        const [builtEvent] = (eventBus as any).buildEvents([event], options)

        redis.lrange = jest.fn((key) => {
          if (key === "staging:test-group-no-sub") {
            return Promise.resolve([JSON.stringify(builtEvent)])
          }
          return Promise.resolve([])
        })

        redis.unlink = jest.fn()
        queue.addBulk = jest.fn()

        await eventBus.releaseGroupedEvents("test-group-no-sub")

        expect(queue.addBulk).not.toHaveBeenCalled()

        expect(redis.unlink).toHaveBeenCalledWith("staging:test-group-no-sub")
      })

      it("should still call interceptors for grouped events without subscribers", async () => {
        const options = { delay: 1000 }
        const event = {
          name: "grouped-event-no-sub-2",
          data: { hi: "1234" },
          metadata: { eventGroupId: "test-group-no-sub-2" },
        }

        await eventBus.emit(event, options)

        const stagedEvent = pipelineMock.rpush.mock.calls.find(
          (call) => call[0] === "staging:test-group-no-sub-2"
        )![1]

        redis.lrange = jest.fn((key) => {
          if (key === "staging:test-group-no-sub-2") {
            return Promise.resolve([stagedEvent])
          }
          return Promise.resolve([])
        })

        redis.unlink = jest.fn()
        queue.addBulk = jest.fn()

        const callInterceptorsSpy = jest.spyOn(
          eventBus as any,
          "callInterceptors"
        )

        await eventBus.releaseGroupedEvents("test-group-no-sub-2")

        expect(callInterceptorsSpy).toHaveBeenCalledTimes(1)
        expect(callInterceptorsSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: "grouped-event-no-sub-2",
            metadata: expect.objectContaining({
              eventGroupId: "test-group-no-sub-2",
              created_at: expect.any(String),
            }),
          }),
          {
            isGrouped: true,
            eventGroupId: "test-group-no-sub-2",
          }
        )

        expect(queue.addBulk).not.toHaveBeenCalled()

        callInterceptorsSpy.mockRestore()
      })
    })
  })

  describe("clearGroupedEvents", () => {
    beforeEach(async () => {
      jest.clearAllMocks()

      eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)
      redis = (eventBus as any).eventBusRedisConnection_
    })

    it("should re-stage a large number of kept events without overflowing the call stack and keep the TTL", async () => {
      const keptCount = 300_000
      const staged = Array.from({ length: keptCount }, (_, i) =>
        JSON.stringify({ name: "kept-event", data: { data: { i } } })
      )
      staged.push(JSON.stringify({ name: "cleared-event", data: {} }))

      redis.lrange = jest.fn().mockResolvedValue(staged)
      redis.pttl = jest.fn().mockResolvedValue(600_000)

      await eventBus.clearGroupedEvents("large-group", {
        eventNames: ["cleared-event"],
      })

      expect(pipelineMock.del).toHaveBeenCalledWith("staging:large-group")

      const pushed = pipelineMock.rpush.mock.calls.flatMap((call) => {
        expect(call[0]).toEqual("staging:large-group")
        return call.slice(1)
      })
      expect(pushed).toHaveLength(keptCount)
      expect(pushed[0]).toEqual(staged[0])
      expect(pushed[keptCount - 1]).toEqual(staged[keptCount - 1])

      expect(pipelineMock.pexpire).toHaveBeenCalledWith(
        "staging:large-group",
        600_000
      )
      expect(pipelineMock.exec).toHaveBeenCalledTimes(1)
    })

    it("should re-stage kept events in a transaction and throw when a command in it fails", async () => {
      const staged = [
        JSON.stringify({ name: "kept-event", data: {} }),
        JSON.stringify({ name: "cleared-event", data: {} }),
      ]
      const rpushError = new Error(
        "OOM command not allowed when used memory > 'maxmemory'."
      )

      redis.lrange = jest.fn().mockResolvedValue(staged)
      redis.pttl = jest.fn().mockResolvedValue(600_000)
      pipelineMock.exec.mockResolvedValueOnce([
        [null, 1],
        [rpushError, null],
        [null, 1],
      ])

      await expect(
        eventBus.clearGroupedEvents("failing-group", {
          eventNames: ["cleared-event"],
        })
      ).rejects.toThrow(rpushError)

      expect(redis.multi).toHaveBeenCalledTimes(1)
      expect(redis.pipeline).not.toHaveBeenCalled()
    })
  })

  describe("worker_", () => {
    describe("Successfully processes the jobs", () => {
      beforeEach(async () => {
        jest.clearAllMocks()

        eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)
      })

      it("should process a simple event with no options", async () => {
        const test: string[] = []

        eventBus.subscribe("eventName", () => {
          test.push("success")

          return Promise.resolve()
        })

        await eventBus.worker_({
          name: "eventName",
          data: { data: { test: 1 } },
          opts: { attempts: 1 },
        } as any)

        expect(loggerMock.info).toHaveBeenCalledTimes(1)
        expect(loggerMock.info).toHaveBeenCalledWith(
          "Processing eventName which has 1 subscribers"
        )

        expect(test).toEqual(["success"])
      })

      it("should parse published_at and created_at as Dates after JSON serialization", async () => {
        const publishedAt = "2026-06-20T12:00:00.000Z"
        const createdAt = "2026-06-20T11:00:00.000Z"
        let receivedPublishedAt: unknown
        let receivedCreatedAt: unknown

        eventBus.subscribe("eventName", (event) => {
          receivedPublishedAt = event.metadata?.published_at
          receivedCreatedAt = event.metadata?.created_at
          return Promise.resolve()
        })

        await eventBus.worker_({
          name: "eventName",
          data: {
            data: { test: 1 },
            metadata: { published_at: publishedAt, created_at: createdAt },
          },
          opts: { attempts: 1 },
        } as any)

        expect(receivedPublishedAt).toBeInstanceOf(Date)
        expect(receivedPublishedAt).toEqual(new Date(publishedAt))
        expect(receivedCreatedAt).toBeInstanceOf(Date)
        expect(receivedCreatedAt).toEqual(new Date(createdAt))
      })

      it("should process event with failing subscribers", async () => {
        const test: string[] = []

        eventBus.subscribe("eventName", () => {
          test.push("hi")
          return Promise.resolve()
        })
        eventBus.subscribe("eventName", () => {
          test.push("fail1")
          throw new Error("fail1")
        })
        eventBus.subscribe("eventName", () => {
          test.push("hi2")
          return Promise.resolve()
        })
        eventBus.subscribe("eventName", () => {
          test.push("fail2")
          return Promise.reject("fail2")
        })

        await eventBus.worker_({
          name: "eventName",
          data: { data: { test: 1 } },
          opts: { attempts: 1 },
          update: (data) => data,
        } as any)

        expect(loggerMock.info).toHaveBeenCalledTimes(1)
        expect(loggerMock.info).toHaveBeenCalledWith(
          "Processing eventName which has 4 subscribers"
        )

        expect(loggerMock.warn).toHaveBeenCalledTimes(5)
        expect(loggerMock.warn).toHaveBeenNthCalledWith(
          1,
          "An error occurred while processing eventName:"
        )
        expect(loggerMock.warn).toHaveBeenNthCalledWith(2, new Error("fail1"))

        expect(loggerMock.warn).toHaveBeenNthCalledWith(
          3,
          "An error occurred while processing eventName:"
        )
        expect(loggerMock.warn).toHaveBeenNthCalledWith(4, "fail2")

        expect(loggerMock.warn).toHaveBeenNthCalledWith(
          5,
          "One or more subscribers of eventName failed. Retrying is not configured. Use 'attempts' option when emitting events."
        )

        expect(test.sort()).toEqual(["hi", "fail1", "hi2", "fail2"].sort())
      })

      it("should retry processing when subcribers fail, if configured - final attempt", async () => {
        eventBus.subscribe("eventName", async () => await Promise.resolve(), {
          subscriberId: "1",
        })
        eventBus.subscribe(
          "eventName",
          async () => await Promise.reject("fail1"),
          {
            subscriberId: "2",
          }
        )

        await eventBus
          .worker_({
            name: "eventName",
            data: {
              data: {},
              completedSubscriberIds: ["1"],
            },
            attemptsMade: 2,
            update: (data) => data,
            opts: { attempts: 2 },
          } as any)
          .catch((error) => void 0)

        expect(loggerMock.warn).toHaveBeenCalledTimes(2)
        expect(loggerMock.warn).toHaveBeenCalledWith(
          "An error occurred while processing eventName:"
        )
        expect(loggerMock.warn).toHaveBeenCalledWith("fail1")

        expect(loggerMock.info).toHaveBeenCalledTimes(2)
        expect(loggerMock.info).toHaveBeenCalledWith(
          "Final retry attempt for eventName"
        )
        expect(loggerMock.info).toHaveBeenCalledWith(
          "Retrying eventName which has 2 subscribers (1 of them failed)"
        )
      })

      it("should retry processing when subcribers fail, if configured", async () => {
        eventBus.subscribe("eventName", async () => await Promise.resolve(), {
          subscriberId: "1",
        })
        eventBus.subscribe(
          "eventName",
          async () => await Promise.reject("fail1"),
          {
            subscriberId: "2",
          }
        )

        await eventBus
          .worker_({
            name: "eventName",
            data: {
              data: {},
              completedSubscriberIds: ["1"],
            },
            attemptsMade: 2,
            updateData: (data) => data,
            opts: { attempts: 3 },
          } as any)
          .catch((err) => void 0)

        expect(loggerMock.warn).toHaveBeenCalledTimes(3)
        expect(loggerMock.warn).toHaveBeenCalledWith(
          "An error occurred while processing eventName:"
        )
        expect(loggerMock.warn).toHaveBeenCalledWith("fail1")

        expect(loggerMock.warn).toHaveBeenCalledWith(
          "One or more subscribers of eventName failed. Retrying..."
        )

        expect(loggerMock.info).toHaveBeenCalledTimes(1)
        expect(loggerMock.info).toHaveBeenCalledWith(
          "Retrying eventName which has 2 subscribers (1 of them failed)"
        )
      })
    })
  })

  describe("In-process subscribers", () => {
    const flush = () => new Promise((resolve) => setImmediate(resolve))

    beforeEach(() => {
      jest.clearAllMocks()

      eventBus = new RedisEventBusService(moduleDeps, {}, moduleDeclaration)

      queue = (eventBus as any).queue_
      queue.addBulk = jest.fn()
      redis = (eventBus as any).eventBusRedisConnection_
    })

    it("runs an in-process subscriber once on emit and does not queue an event only it subscribes to", async () => {
      const inProcess = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("*", inProcess, { inProcess: true })

      await eventBus.emit({ name: "product.updated", data: { id: "prod_1" } })
      await flush()

      expect(inProcess).toHaveBeenCalledTimes(1)
      expect(inProcess).toHaveBeenCalledWith({
        name: "product.updated",
        data: { id: "prod_1" },
        metadata: expect.objectContaining({
          created_at: expect.any(Date),
          published_at: expect.any(Date),
        }),
      })
      expect(queue.addBulk).not.toHaveBeenCalled()
      expect(eventBus.eventToSubscribersMap.get("*")).toBeUndefined()
    })

    it("queues an event with a regular subscriber, and the worker skips in-process subscribers", async () => {
      const inProcess = jest.fn().mockResolvedValue(undefined)
      const queued = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("*", inProcess, { inProcess: true })
      eventBus.subscribe("product.updated", queued)

      await eventBus.emit({ name: "product.updated", data: { id: "prod_1" } })
      await flush()

      expect(queue.addBulk).toHaveBeenCalledTimes(1)
      expect(inProcess).toHaveBeenCalledTimes(1)

      await eventBus.worker_({
        name: "product.updated",
        data: { data: { id: "prod_1" }, metadata: {} },
        opts: { attempts: 1 },
        attemptsMade: 1,
        updateData: jest.fn(),
      } as any)

      expect(queued).toHaveBeenCalledTimes(1)
      expect(inProcess).toHaveBeenCalledTimes(1)
    })

    it("does not fail emit when an in-process subscriber throws", async () => {
      const failing = jest.fn().mockRejectedValue(new Error("boom"))
      const throwing = jest.fn(() => {
        throw new Error("sync boom")
      })
      const other = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("*", failing, { inProcess: true })
      eventBus.subscribe("*", throwing as any, { inProcess: true })
      eventBus.subscribe("product.updated", other, { inProcess: true })

      await expect(
        eventBus.emit({ name: "product.updated", data: { id: "prod_1" } })
      ).resolves.toBeUndefined()
      await flush()

      expect(other).toHaveBeenCalledTimes(1)
      expect(loggerMock.error).toHaveBeenCalledWith(
        "An error occurred in an in-process subscriber of product.updated:"
      )
      expect(loggerMock.error).toHaveBeenCalledWith(new Error("boom"))
      expect(loggerMock.error).toHaveBeenCalledWith(new Error("sync boom"))
    })

    it("runs in-process subscribers of grouped events on release only", async () => {
      const inProcess = jest.fn().mockResolvedValue(undefined)
      eventBus.subscribe("*", inProcess, { inProcess: true })
      redis.unlink = jest.fn()

      await eventBus.emit([
        {
          name: "product.created",
          data: { id: "prod_1" },
          metadata: { eventGroupId: "group-1" },
        },
        {
          name: "product.created",
          data: { id: "prod_2" },
          metadata: { eventGroupId: "group-2" },
        },
      ])
      await flush()

      expect(inProcess).not.toHaveBeenCalled()
      expect(queue.addBulk).not.toHaveBeenCalled()

      const staged = Object.fromEntries(
        pipelineMock.rpush.mock.calls.map((call) => [call[0], call.slice(1)])
      )
      redis.lrange = jest.fn((key) => Promise.resolve(staged[key] ?? []))

      await eventBus.clearGroupedEvents("group-2")
      await eventBus.releaseGroupedEvents("group-1")
      await flush()

      expect(inProcess).toHaveBeenCalledTimes(1)
      expect(inProcess).toHaveBeenCalledWith({
        name: "product.created",
        data: { id: "prod_1" },
        metadata: expect.objectContaining({
          eventGroupId: "group-1",
          created_at: expect.any(Date),
          published_at: expect.any(Date),
        }),
      })
      expect(queue.addBulk).not.toHaveBeenCalled()
    })
  })
})
