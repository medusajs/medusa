import { IEventBusModuleService, Message } from "@medusajs/types"
import { composeMessage } from "@medusajs/utils"
import { setTimeout as sleep } from "timers/promises"
import {
  CreateBusOptions,
  DeadLetter,
  EventBusContractProvider,
  runId,
} from "./types"

// How long to watch for a delivery that must not happen.
const QUIET_MS = 1_000
// The same, once the provider has nothing pending.
const IDLE_QUIET_MS = 200
// Longer than a test watches, short enough that a provider holding it in a
// timer (local) doesn't keep the process alive for long.
const LONG_DELAY_MS = 3_000

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 10_000
) {
  const deadline = Date.now() + timeoutMs
  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for the condition")
    }
    await sleep(20)
  }
}

const message = (
  name: string,
  {
    data = {},
    options,
    eventGroupId,
  }: {
    data?: Record<string, unknown>
    options?: Record<string, unknown>
    eventGroupId?: string
  } = {}
): Message =>
  composeMessage(name, {
    data,
    action: "created",
    source: "test",
    object: "test",
    context: eventGroupId ? { eventGroupId } : {},
    options,
  })

/**
 * A subscriber that records the events it receives and when.
 */
const recorder = (
  run: (call: number, event: any) => unknown = () => undefined
): jest.Mock & { at: number[]; ids: () => string[] } => {
  const at: number[] = []
  const fn = jest.fn(async (event) => {
    at.push(Date.now())
    await run(fn.mock.calls.length, event)
    return event
  }) as jest.Mock & { at: number[]; ids: () => string[] }
  fn.at = at
  fn.ids = () => fn.mock.calls.map(([event]) => event.data?.id)
  return fn
}

const failing = (failures = Infinity) =>
  recorder((call) => {
    if (call <= failures) {
      throw new Error(`failure ${call}`)
    }
  })

/**
 * The contract every event bus provider is held to, so an app switches
 * providers by config only. Where a provider legitimately differs, the test
 * asserts the behaviour the provider declares and names it in its title.
 */
export function eventBusContractSuite(provider: EventBusContractProvider) {
  const behaviour = provider.behaviour
  const declared = (value: unknown) => `[${provider.name}: ${value}]`

  describe(`Event bus contract: ${provider.name}`, () => {
    const buses: IEventBusModuleService[] = []
    let groupSeq = 0
    const groupId = () => `contract-${runId}-${Date.now()}-${++groupSeq}`

    const createBus = async (options?: CreateBusOptions) => {
      const bus = await provider.createBus(options)
      buses.push(bus)
      return bus
    }
    const startBus = async (options?: CreateBusOptions) => {
      const bus = await createBus(options)
      await provider.start(bus)
      return bus
    }

    /**
     * Makes every emitted event pending before any is delivered: events are
     * emitted on an instance that doesn't deliver, then a delivering one
     * starts. A provider that can't share events between instances emits
     * and delivers on one bus.
     */
    const deliverBacklog = async ({
      subscribe,
      emit,
      concurrency,
    }: {
      subscribe: (bus: IEventBusModuleService, delivers: boolean) => void
      emit: (bus: IEventBusModuleService) => Promise<void>
      concurrency?: number
    }) => {
      if (!behaviour.crossInstance) {
        const bus = await startBus({ concurrency })
        subscribe(bus, true)
        await emit(bus)
        return
      }
      // A bus only stores events it has a subscriber for.
      const emitter = await createBus({ workerMode: "server" })
      subscribe(emitter, false)
      await emit(emitter)
      const worker = await createBus({ workerMode: "worker", concurrency })
      subscribe(worker, true)
      await provider.start(worker)
    }

    /**
     * Waits for anything that could still be delivered: until the provider
     * has nothing pending, or for `fallbackMs` when it can't tell.
     */
    const settle = async (fallbackMs = QUIET_MS) => {
      const pendingCount = provider.pendingCount
      if (!pendingCount) {
        await sleep(fallbackMs)
        return
      }
      await waitFor(async () => (await pendingCount()) === 0)
      await sleep(IDLE_QUIET_MS)
    }

    beforeAll(async () => {
      await provider.setup?.()
    })

    afterAll(async () => {
      await provider.teardown?.()
    })

    afterEach(async () => {
      for (const bus of buses.splice(0)) {
        await provider.shutdown(bus)
      }
      await provider.reset()
    })

    describe("emit and subscribe", () => {
      it("delivers an event to its subscribers with its data and metadata", async () => {
        const bus = await startBus()
        const first = recorder()
        const second = recorder()
        bus.subscribe("contract.created", first)
        bus.subscribe("contract.created", second)

        await bus.emit(message("contract.created", { data: { id: "1" } }))

        await waitFor(() => first.mock.calls.length === 1)
        await waitFor(() => second.mock.calls.length === 1)
        expect(first).toHaveBeenCalledWith({
          name: "contract.created",
          data: { id: "1" },
          metadata: expect.objectContaining({
            source: "test",
            object: "test",
            action: "created",
            created_at: expect.any(Date),
            published_at: expect.any(Date),
          }),
        })
      })

      it("delivers every event of an emitted array", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        bus.subscribe("contract.created", subscriber)

        await bus.emit([
          message("contract.created", { data: { id: "1" } }),
          message("contract.created", { data: { id: "2" } }),
        ])

        await waitFor(() => subscriber.mock.calls.length === 2)
        expect(
          subscriber.mock.calls.map(([event]) => event.data.id).sort()
        ).toEqual(["1", "2"])
      })

      it("stops delivering to an unsubscribed subscriber", async () => {
        const bus = await startBus()
        const kept = recorder()
        const removed = recorder()
        bus.subscribe("contract.created", kept, { subscriberId: "kept" })
        bus.subscribe("contract.created", removed, { subscriberId: "removed" })
        bus.unsubscribe("contract.created", removed, {
          subscriberId: "removed",
        })

        await bus.emit(message("contract.created"))

        await waitFor(() => kept.mock.calls.length === 1)
        await settle(200)
        expect(removed).not.toHaveBeenCalled()
      })

      it(`delivers events emitted by another instance ${declared(
        behaviour.crossInstance ? "across instances" : "in-process only"
      )}`, async () => {
        const subscriber = recorder()
        await deliverBacklog({
          subscribe: (bus, delivers) =>
            bus.subscribe(
              "contract.created",
              delivers ? subscriber : recorder()
            ),
          emit: (bus) => bus.emit(message("contract.created")),
        })

        await waitFor(() => subscriber.mock.calls.length === 1)
      })
    })

    describe("wildcard subscribers", () => {
      it("receive every event, including events without a subscriber of their own", async () => {
        const bus = await startBus()
        const wildcard = recorder()
        const named = recorder()
        bus.subscribe("*", wildcard)
        bus.subscribe("contract.named", named)

        await bus.emit([message("contract.named"), message("contract.other")])

        await waitFor(() => wildcard.mock.calls.length === 2)
        await waitFor(() => named.mock.calls.length === 1)
        expect(wildcard.mock.calls.map(([event]) => event.name).sort()).toEqual(
          ["contract.named", "contract.other"]
        )
      })
    })

    describe("interceptors", () => {
      it(`see an emitted event ${declared(
        behaviour.interceptors === "at-emit"
          ? "when it is emitted, before its delay"
          : "when it is delivered, after its delay"
      )}`, async () => {
        const bus = await startBus()
        const interceptor = jest.fn()
        const subscriber = recorder()
        bus.addInterceptor!(interceptor)
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created", { data: { id: "1" } }), {
          delay: QUIET_MS,
        })
        await sleep(100)

        if (behaviour.interceptors === "at-emit") {
          expect(interceptor).toHaveBeenCalledTimes(1)
        } else {
          expect(interceptor).not.toHaveBeenCalled()
        }
        await waitFor(() => subscriber.mock.calls.length === 1)
        await waitFor(() => interceptor.mock.calls.length === 1)
        expect(interceptor).toHaveBeenCalledWith(
          expect.objectContaining({
            name: "contract.created",
            data: { id: "1" },
          }),
          { isGrouped: false }
        )
      })

      it("see a grouped event when its group is released, not when it is emitted", async () => {
        const bus = await startBus()
        const interceptor = jest.fn()
        const group = groupId()
        bus.addInterceptor!(interceptor)
        bus.subscribe("contract.created", recorder())

        await bus.emit(message("contract.created", { eventGroupId: group }))
        expect(interceptor).not.toHaveBeenCalled()

        await bus.releaseGroupedEvents(group)

        await waitFor(() => interceptor.mock.calls.length === 1)
        expect(interceptor).toHaveBeenCalledWith(
          expect.objectContaining({ name: "contract.created" }),
          { isGrouped: true, eventGroupId: group }
        )
      })

      it("don't stop delivery when they throw", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        bus.addInterceptor!(() => {
          throw new Error("interceptor failure")
        })
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created"))

        await waitFor(() => subscriber.mock.calls.length === 1)
      })
    })

    describe("in-process subscribers", () => {
      it("run on the emitting instance at once, ignoring the delay", async () => {
        const bus = await createBus({ workerMode: "server" })
        const inProcess = recorder()
        bus.subscribe("contract.created", inProcess, { inProcess: true })

        await bus.emit(message("contract.created"), { delay: LONG_DELAY_MS })

        await waitFor(() => inProcess.mock.calls.length === 1)
        expect(inProcess).toHaveBeenCalledWith(
          expect.objectContaining({
            name: "contract.created",
            metadata: expect.objectContaining({
              published_at: expect.any(Date),
            }),
          })
        )
      })

      it("run at most once, without retries", async () => {
        const bus = await startBus()
        const inProcess = failing()
        const queued = recorder()
        bus.subscribe("contract.created", inProcess, { inProcess: true })
        bus.subscribe("contract.created", queued)

        await bus.emit(message("contract.created"), { attempts: 3 })

        await waitFor(() => queued.mock.calls.length === 1)
        await settle()
        expect(inProcess).toHaveBeenCalledTimes(1)
      })

      it("run when a group is released, and never for a cleared group", async () => {
        const bus = await startBus()
        const inProcess = recorder()
        bus.subscribe("contract.created", inProcess, { inProcess: true })
        const released = groupId()
        const cleared = groupId()

        await bus.emit([
          message("contract.created", { eventGroupId: released }),
          message("contract.created", { eventGroupId: cleared }),
        ])
        expect(inProcess).not.toHaveBeenCalled()

        await bus.clearGroupedEvents(cleared)
        await bus.releaseGroupedEvents(cleared)
        await bus.releaseGroupedEvents(released)

        await waitFor(() => inProcess.mock.calls.length === 1)
        await settle(200)
        expect(inProcess).toHaveBeenCalledTimes(1)
        expect(inProcess.mock.calls[0][0].metadata.eventGroupId).toBe(released)
      })
    })

    describe("retries", () => {
      it(`run again ${declared(
        behaviour.retries === "failed-only"
          ? "only the subscribers that failed"
          : "nothing: subscribers run once and errors are logged"
      )}`, async () => {
        const bus = await startBus()
        const succeeding = recorder()
        const flaky = failing(1)
        bus.subscribe("contract.created", succeeding, {
          subscriberId: "succeeding",
        })
        bus.subscribe("contract.created", flaky, { subscriberId: "flaky" })

        await bus.emit(message("contract.created"), {
          attempts: 3,
          backoff: 100,
        })

        if (behaviour.retries === "failed-only") {
          await waitFor(() => flaky.mock.calls.length === 2)
        } else {
          await waitFor(() => flaky.mock.calls.length === 1)
        }
        await settle()
        expect(succeeding).toHaveBeenCalledTimes(1)
        expect(flaky).toHaveBeenCalledTimes(
          behaviour.retries === "failed-only" ? 2 : 1
        )
      })

      it(`stop after the last attempt ${declared(
        behaviour.retries === "failed-only" ? "attempts: 3" : "no retries"
      )}`, async () => {
        const bus = await startBus()
        const subscriber = failing()
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created"), {
          attempts: 3,
          backoff: 100,
        })

        const attempts = behaviour.retries === "failed-only" ? 3 : 1
        await waitFor(() => subscriber.mock.calls.length === attempts)
        await settle()
        expect(subscriber).toHaveBeenCalledTimes(attempts)
      })

      it(`take the module's jobOptions as defaults ${declared(
        behaviour.retries === "failed-only" ? "honoured" : "no retries"
      )}`, async () => {
        const bus = await startBus({
          jobOptions: { attempts: 2, backoff: 100 },
        })
        const subscriber = failing()
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created"))

        const attempts = behaviour.retries === "failed-only" ? 2 : 1
        await waitFor(() => subscriber.mock.calls.length === attempts)
        await settle()
        expect(subscriber).toHaveBeenCalledTimes(attempts)
      })
    })

    describe("backoff", () => {
      if (behaviour.retries === "none") {
        it(`is not applied ${declared("no retries")}`, async () => {
          const bus = await startBus()
          const subscriber = failing(1)
          bus.subscribe("contract.created", subscriber)

          await bus.emit(message("contract.created"), {
            attempts: 2,
            backoff: { type: "fixed", delay: 300 },
          })

          await waitFor(() => subscriber.mock.calls.length === 1)
          await settle()
          expect(subscriber).toHaveBeenCalledTimes(1)
        })
        return
      }

      it("waits a fixed delay between attempts", async () => {
        const bus = await startBus()
        const subscriber = failing(1)
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created"), {
          attempts: 2,
          backoff: { type: "fixed", delay: 1_000 },
        })

        await waitFor(() => subscriber.mock.calls.length === 2)
        expect(subscriber.at[1] - subscriber.at[0]).toBeGreaterThanOrEqual(900)
      })

      it("doubles an exponential delay after every failed attempt", async () => {
        const bus = await startBus()
        const subscriber = failing(2)
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created"), {
          attempts: 3,
          backoff: { type: "exponential", delay: 400 },
        })

        await waitFor(() => subscriber.mock.calls.length === 3)
        const [first, second, third] = subscriber.at
        const firstGap = second - first
        const secondGap = third - second
        expect(firstGap).toBeGreaterThanOrEqual(350)
        expect(secondGap).toBeGreaterThanOrEqual(750)
        // Doubled, not fixed: about 400ms longer, with room for scheduling.
        expect(secondGap - firstGap).toBeGreaterThanOrEqual(200)
      })
    })

    describe("delay", () => {
      it("holds an event back for the delay", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        bus.subscribe("contract.created", subscriber)

        const emittedAt = Date.now()
        await bus.emit(message("contract.created"), { delay: 1_000 })

        await sleep(500)
        expect(subscriber).not.toHaveBeenCalled()
        await waitFor(() => subscriber.mock.calls.length === 1)
        expect(subscriber.at[0] - emittedAt).toBeGreaterThanOrEqual(900)
      })

      it(`reads a message's own options over the emit's ${declared(
        behaviour.messageOptions === "read"
          ? "message options win"
          : "only the emit's options are read"
      )}`, async () => {
        const bus = await startBus()
        const subscriber = recorder()
        bus.subscribe("contract.created", subscriber)

        await bus.emit(
          [
            message("contract.created", { data: { id: "now" } }),
            message("contract.created", {
              data: { id: "later" },
              options: { delay: LONG_DELAY_MS },
            }),
          ],
          { delay: 0 }
        )

        await sleep(QUIET_MS)
        expect(subscriber.ids().sort()).toEqual(
          behaviour.messageOptions === "read" ? ["now"] : ["later", "now"]
        )
      })
    })

    describe("priority", () => {
      it(`delivers a lower priority first ${declared(
        behaviour.priority
      )}`, async () => {
        const subscriber = recorder()
        await deliverBacklog({
          concurrency: 1,
          subscribe: (bus, delivers) =>
            bus.subscribe(
              "contract.created",
              delivers ? subscriber : recorder()
            ),
          emit: (bus) =>
            bus.emit([
              message("contract.created", {
                data: { id: "low" },
                options: { priority: 300 },
              }),
              message("contract.created", { data: { id: "default" } }),
              message("contract.created", {
                data: { id: "high" },
                options: { priority: 1 },
              }),
            ]),
        })

        await waitFor(() => subscriber.mock.calls.length === 3)
        expect(subscriber.ids()).toEqual(
          behaviour.priority === "honoured"
            ? ["high", "default", "low"]
            : ["low", "default", "high"]
        )
      })
    })

    describe("deduplication", () => {
      it(`drops an emit while one with the same id is pending ${declared(
        behaviour.dedup === "none" ? "no deduplication" : "dropped"
      )}`, async () => {
        const subscriber = recorder()
        await deliverBacklog({
          subscribe: (bus, delivers) =>
            bus.subscribe(
              "contract.created",
              delivers ? subscriber : recorder()
            ),
          emit: async (bus) => {
            for (const id of ["first", "second"]) {
              await bus.emit(message("contract.created", { data: { id } }), {
                deduplication: { id: "contract-dedup" },
              })
              await bus.emit(
                message("contract.created", { data: { id: `job-${id}` } }),
                { jobId: "contract:job" }
              )
            }
          },
        })

        const expected =
          behaviour.dedup === "none"
            ? ["first", "job-first", "second", "job-second"]
            : ["first", "job-first"]
        await waitFor(() => subscriber.mock.calls.length === expected.length)
        await settle()
        expect(subscriber.ids().sort()).toEqual(expected.sort())
      })

      it(`accepts the id again once the first event was delivered ${declared(
        behaviour.dedup === "ttl"
          ? "not within the ttl"
          : behaviour.dedup === "none"
            ? "no deduplication"
            : "accepted, even within the ttl"
      )}`, async () => {
        const bus = await startBus()
        const subscriber = recorder()
        bus.subscribe("contract.created", subscriber)
        const options = { deduplication: { id: "contract-ttl", ttl: 60_000 } }

        await bus.emit(
          message("contract.created", { data: { id: "first" } }),
          options
        )
        await waitFor(() => subscriber.mock.calls.length === 1)
        // Until the provider has finished with the delivered event.
        await settle(500)
        await bus.emit(
          message("contract.created", { data: { id: "second" } }),
          options
        )

        await settle()
        expect(subscriber.ids()).toEqual(
          behaviour.dedup === "ttl" ? ["first"] : ["first", "second"]
        )
      })
    })

    describe("ordering", () => {
      it(`delivers the events of an ordering key in emit order ${declared(
        behaviour.ordering === "per-key"
          ? "per key, over priority"
          : "the key is ignored"
      )}`, async () => {
        const subscriber = recorder()
        await deliverBacklog({
          concurrency: 1,
          subscribe: (bus, delivers) =>
            bus.subscribe(
              "contract.created",
              delivers ? subscriber : recorder()
            ),
          emit: (bus) =>
            bus.emit(
              ["1", "2", "3"].map((id, index) =>
                message("contract.created", {
                  data: { id },
                  options: { orderingKey: "contract-key", priority: 3 - index },
                })
              )
            ),
        })

        await waitFor(() => subscriber.mock.calls.length === 3)
        const expected =
          behaviour.ordering === "per-key" || behaviour.priority === "ignored"
            ? ["1", "2", "3"]
            : // Priority alone decides.
              ["3", "2", "1"]
        expect(subscriber.ids()).toEqual(expected)
      })
    })

    describe("grouped events", () => {
      it("are delivered only once their group is released", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        const group = groupId()
        bus.subscribe("contract.created", subscriber)

        await bus.emit([
          message("contract.created", {
            data: { id: "1" },
            eventGroupId: group,
          }),
          message("contract.created", {
            data: { id: "2" },
            eventGroupId: group,
          }),
        ])
        await settle(300)
        expect(subscriber).not.toHaveBeenCalled()

        await bus.releaseGroupedEvents(group)

        await waitFor(() => subscriber.mock.calls.length === 2)
        expect(subscriber.ids().sort()).toEqual(["1", "2"])
        expect(subscriber).toHaveBeenCalledWith({
          name: "contract.created",
          data: { id: "1" },
          metadata: expect.objectContaining({
            eventGroupId: group,
            created_at: expect.any(Date),
            published_at: expect.any(Date),
          }),
        })
      })

      it("are dropped when their group is cleared", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        const group = groupId()
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created", { eventGroupId: group }))
        await bus.clearGroupedEvents(group)
        await bus.releaseGroupedEvents(group)

        await settle(500)
        expect(subscriber).not.toHaveBeenCalled()
      })

      it("are dropped by name when their group is cleared with event names", async () => {
        const bus = await startBus()
        const kept = recorder()
        const cleared = recorder()
        const group = groupId()
        bus.subscribe("contract.kept", kept)
        bus.subscribe("contract.cleared", cleared)

        await bus.emit([
          message("contract.kept", { eventGroupId: group }),
          message("contract.cleared", { eventGroupId: group }),
        ])
        await bus.clearGroupedEvents(group, {
          eventNames: ["contract.cleared"],
        })
        await bus.releaseGroupedEvents(group)

        await waitFor(() => kept.mock.calls.length === 1)
        await settle(300)
        expect(cleared).not.toHaveBeenCalled()
      })

      it("are kept apart by group", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        const released = groupId()
        const other = groupId()
        bus.subscribe("contract.created", subscriber)

        await bus.emit([
          message("contract.created", {
            data: { id: "released" },
            eventGroupId: released,
          }),
          message("contract.created", {
            data: { id: "other" },
            eventGroupId: other,
          }),
        ])
        await bus.releaseGroupedEvents(released)

        await waitFor(() => subscriber.mock.calls.length === 1)
        await settle(300)
        expect(subscriber.ids()).toEqual(["released"])
      })

      it("apply their delay from the release, not the emit", async () => {
        const bus = await startBus()
        const subscriber = recorder()
        const group = groupId()
        bus.subscribe("contract.created", subscriber)

        await bus.emit(message("contract.created", { eventGroupId: group }), {
          delay: QUIET_MS,
        })
        await sleep(QUIET_MS / 2)
        const releasedAt = Date.now()
        await bus.releaseGroupedEvents(group)

        await waitFor(() => subscriber.mock.calls.length === 1)
        expect(subscriber.at[0] - releasedAt).toBeGreaterThanOrEqual(
          QUIET_MS - 100
        )
      })
    })

    describe("failed deliveries", () => {
      it(`are ${
        behaviour.failedDeliveries === "kept"
          ? "kept and retried for the failed subscribers only"
          : "not kept"
      } ${declared(behaviour.failedDeliveries)}`, async () => {
        const bus = await startBus()
        const succeeding = recorder()
        let fail = true
        const failingUntilFixed = recorder(() => {
          if (fail) {
            throw new Error("not yet")
          }
        })
        bus.subscribe("contract.failed", succeeding, {
          subscriberId: "succeeding",
        })
        bus.subscribe("contract.failed", failingUntilFixed, {
          subscriberId: "failing",
        })

        await bus.emit(message("contract.failed", { data: { id: "1" } }), {
          attempts: 2,
          backoff: 100,
        })

        const attempts = behaviour.retries === "failed-only" ? 2 : 1
        await waitFor(() => failingUntilFixed.mock.calls.length === attempts)

        if (behaviour.failedDeliveries === "dropped") {
          expect(provider.deadLetters).toBeUndefined()
          // Nothing is left that could deliver it again.
          await settle()
          expect(failingUntilFixed).toHaveBeenCalledTimes(attempts)
          if (provider.pendingCount) {
            expect(await provider.pendingCount()).toBe(0)
          }
          return
        }

        const deadLetterApi = provider.deadLetters!
        let deadLetters: DeadLetter[] = []
        await waitFor(async () => {
          deadLetters = await deadLetterApi.list(bus, "contract.failed")
          return deadLetters.length === 1
        })
        expect(deadLetters[0]).toEqual(
          expect.objectContaining({
            data: { id: "1" },
            completed_subscriber_ids: ["succeeding"],
          })
        )

        fail = false
        await deadLetterApi.retry(bus, [deadLetters[0].id])

        await waitFor(
          () => failingUntilFixed.mock.calls.length === attempts + 1
        )
        await waitFor(
          async () =>
            (await deadLetterApi.list(bus, "contract.failed")).length === 0
        )
        expect(succeeding).toHaveBeenCalledTimes(1)
      })
    })

    describe("workers", () => {
      it(`deliver each event once between them ${declared(
        behaviour.crossInstance
          ? "two workers share the backlog"
          : "one bus delivers what it emits"
      )}`, async () => {
        const ids = Array.from({ length: 40 }, (_, i) => String(i))
        const deliveredBy: string[][] = [[], []]
        const subscriberOf = (worker: number) =>
          recorder(async (_, event) => {
            deliveredBy[worker].push(event.data.id)
            await sleep(20)
          })
        const emit = (bus: IEventBusModuleService) =>
          bus.emit(
            ids.map((id) => message("contract.created", { data: { id } }))
          )

        if (!behaviour.crossInstance) {
          const bus = await startBus()
          bus.subscribe("contract.created", subscriberOf(0))
          await emit(bus)
        } else {
          for (const worker of [0, 1]) {
            const bus = await createBus({
              workerMode: "worker",
              concurrency: 4,
            })
            bus.subscribe("contract.created", subscriberOf(worker))
            await provider.start(bus)
          }
          const emitter = await createBus({ workerMode: "server" })
          emitter.subscribe("contract.created", recorder())
          await emit(emitter)
        }

        const delivered = () => [...deliveredBy[0], ...deliveredBy[1]]
        await waitFor(() => delivered().length >= ids.length)
        await settle()
        expect(delivered().sort()).toEqual([...ids].sort())
        if (behaviour.crossInstance) {
          expect(deliveredBy[0].length).toBeGreaterThan(0)
          expect(deliveredBy[1].length).toBeGreaterThan(0)
        }
      })

      it(`deliver at most concurrency events at once ${declared(
        behaviour.concurrency === "honoured"
          ? "concurrency: 3"
          : "every event at once"
      )}`, async () => {
        const total = 9
        let running = 0
        let mostRunning = 0
        const subscriber = recorder(async () => {
          mostRunning = Math.max(mostRunning, ++running)
          await sleep(100)
          running--
        })
        await deliverBacklog({
          concurrency: 3,
          subscribe: (bus, delivers) =>
            bus.subscribe(
              "contract.created",
              delivers ? subscriber : recorder()
            ),
          emit: (bus) =>
            bus.emit(
              Array.from({ length: total }, (_, i) =>
                message("contract.created", { data: { id: String(i) } })
              )
            ),
        })

        await waitFor(() => subscriber.mock.calls.length === total)
        await waitFor(() => running === 0)
        expect(mostRunning).toBe(
          behaviour.concurrency === "honoured" ? 3 : total
        )
      })
    })

    describe("shutdown", () => {
      it(`lets a delivery in progress finish ${declared(
        behaviour.shutdown === "waits"
          ? "and waits for it"
          : "without waiting for it"
      )}`, async () => {
        let release!: () => void
        const gate = new Promise<void>((resolve) => (release = resolve))
        let finished = false
        const subscriber = recorder(async () => {
          await gate
          finished = true
        })
        const bus = await startBus()
        bus.subscribe("contract.created", subscriber)
        await bus.emit(message("contract.created", { data: { id: "1" } }))
        await waitFor(() => subscriber.mock.calls.length === 1)

        let stopped = false
        buses.splice(buses.indexOf(bus), 1)
        const stopping = provider.shutdown(bus).then(() => (stopped = true))
        // Well within the Postgres subscriber timeout, so the delivery
        // doesn't fail.
        await sleep(150)
        expect(stopped).toBe(behaviour.shutdown === "doesn't-wait")
        release()
        await stopping
        if (behaviour.shutdown === "waits") {
          expect(finished).toBe(true)
        }
        await waitFor(() => finished)

        if (behaviour.crossInstance) {
          const next = await startBus()
          const after = recorder()
          next.subscribe("contract.created", after)
          await settle()
          expect(after).not.toHaveBeenCalled()
        }
        expect(subscriber).toHaveBeenCalledTimes(1)
      })
    })

    describe("crashes", () => {
      it(`leave a delivery in progress ${declared(
        behaviour.crashRecovery === "redelivered"
          ? "delivered again by another instance"
          : "lost with the process"
      )}`, async () => {
        // Never returns: its process is gone.
        const crashed = recorder(() => new Promise(() => {}))
        const after = recorder()

        if (behaviour.crashRecovery === "lost") {
          const bus = await startBus()
          bus.subscribe("contract.created", crashed)
          // A provider that retries would deliver it again.
          await bus.emit(message("contract.created", { data: { id: "1" } }), {
            attempts: 3,
          })
          await waitFor(() => crashed.mock.calls.length === 1)
          buses.splice(buses.indexOf(bus), 1)
          await provider.shutdown(bus)

          const next = await startBus()
          next.subscribe("contract.created", after)
          await settle()
          expect(after).not.toHaveBeenCalled()
          return
        }

        const emitter = await createBus({ workerMode: "server" })
        emitter.subscribe("contract.created", recorder())
        await emitter.emit(message("contract.created", { data: { id: "1" } }))
        const dying = await createBus({
          workerMode: "worker",
          fastCrashRecovery: true,
        })
        dying.subscribe("contract.created", crashed)
        await provider.start(dying)
        await waitFor(() => crashed.mock.calls.length === 1)

        await provider.crash!(dying)

        const next = await createBus({
          workerMode: "worker",
          fastCrashRecovery: true,
        })
        next.subscribe("contract.created", after)
        await provider.start(next)
        await waitFor(() => after.mock.calls.length === 1)
        expect(after.ids()).toEqual(["1"])
        await settle()
        expect(after).toHaveBeenCalledTimes(1)
      })
    })

    describe("subscriber timeout", () => {
      const timeoutMs = behaviour.subscriberTimeoutMs

      it(`fails the attempt of a subscriber that runs too long ${declared(
        timeoutMs === "none"
          ? "no timeout: the subscriber runs to completion"
          : `fails after ${timeoutMs}ms`
      )}`, async () => {
        const bus = await startBus()
        // Longer than the timeout, but not so long a provider without one
        // holds the suite up.
        const runMs = timeoutMs === "none" ? 1_500 : timeoutMs * 3
        const slow = recorder((call) => (call === 1 ? sleep(runMs) : undefined))
        bus.subscribe("contract.created", slow)

        await bus.emit(message("contract.created"), {
          attempts: 2,
          backoff: 100,
        })

        if (timeoutMs === "none") {
          await waitFor(() => slow.mock.calls.length === 1)
          await sleep(runMs)
          await settle()
          expect(slow).toHaveBeenCalledTimes(1)
        } else {
          await waitFor(() => slow.mock.calls.length === 2)
          // Retried before the first call finished.
          expect(slow.at[1] - slow.at[0]).toBeLessThan(runMs)
        }
      })
    })
  })
}
