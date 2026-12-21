import { asValue } from "@medusajs/framework/awilix"
import type { IEventBusModuleService } from "@medusajs/framework/types"
import {
  createMedusaContainer,
  Modules,
  withEventGrouping,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createEngine,
  Engine,
  createOutbox,
  MemoryStore,
} from "@medusajs/workflow-engine"
import { createEventPublisher } from "../events/event-group-router"
import { WorkflowsModuleService } from "../services"

describe("grouped events of a workflow", () => {
  let emitted: { name: string; metadata?: Record<string, unknown> }[]
  let service: WorkflowsModuleService
  let engine: Engine
  let releaseOnBus: jest.Mock

  const createService = () => {
    emitted = []
    releaseOnBus = jest.fn(async () => {})
    const bus = withEventGrouping({
      emit: async (data: any) => {
        emitted.push(...(Array.isArray(data) ? data : [data]))
      },
      releaseGroupedEvents: releaseOnBus,
      clearGroupedEvents: async () => {},
    } as unknown as IEventBusModuleService)

    const container = createMedusaContainer()
    container.register(Modules.EVENT_BUS, asValue(bus))

    const store = new MemoryStore()
    const outbox = createOutbox(store, {
      publish: createEventPublisher(() => bus),
      groupOf: (run) => run.context?.eventGroupId as string | undefined,
      releases: (run) => !run.context?.preventReleaseEvents,
    })
    engine = createEngine({ store, outbox })
    service = new WorkflowsModuleService({
      workflowEngine: engine,
      workflowOutbox: outbox,
      sharedContainer: container,
      logger: { error: () => {}, warn: () => {} } as any,
    })
  }

  beforeEach(async () => {
    createService()
    await service.__hooks.onApplicationStart()
  })

  afterEach(async () => {
    await engine.shutdown({ graceMs: 0 })
  })

  const emitStep = createStep(
    "emit-grouped",
    async (name: string, { container, context }) => {
      await container.resolve<IEventBusModuleService>(Modules.EVENT_BUS).emit({
        name,
        data: {},
        metadata: { eventGroupId: context!.eventGroupId },
      })
      return new StepResponse(name)
    }
  )
  const failStep = createStep("fail-after-emit", async () => {
    throw new Error("boom")
  })

  it("publishes events emitted inside the run once it succeeds", async () => {
    const workflow = createWorkflow("events-ok", () => {
      emitStep("product.created")
      return new WorkflowResponse(void 0)
    })
    await service.registerWorkflows([workflow])

    await service.run("events-ok", { throwOnError: true })

    expect(emitted).toEqual([
      expect.objectContaining({ name: "product.created", metadata: {} }),
    ])
  })

  it("drops events emitted inside a run that fails", async () => {
    const workflow = createWorkflow("events-failed", () => {
      emitStep("product.created")
      failStep()
      return new WorkflowResponse(void 0)
    })
    await service.registerWorkflows([workflow])

    await service.run("events-failed", { throwOnError: false })

    expect(emitted).toEqual([])
  })

  it("does not release groups on the event bus for runs the outbox stages", async () => {
    const workflow = createWorkflow("events-staged", () => {
      emitStep("product.created")
      return new WorkflowResponse(void 0)
    })
    await service.registerWorkflows([workflow])

    await service.run("events-staged", { throwOnError: true })

    expect(releaseOnBus).not.toHaveBeenCalled()
  })

  it("releases groups on the event bus for runs started before the application started", async () => {
    await engine.shutdown({ graceMs: 0 })
    createService()
    const workflow = createWorkflow("events-before-start", () => {
      emitStep("product.created")
      return new WorkflowResponse(void 0)
    })
    await service.registerWorkflows([workflow])

    const { transaction } = await service.run("events-before-start", {
      throwOnError: true,
    })

    expect(releaseOnBus).toHaveBeenCalledWith(
      transaction.getFlow().metadata.eventGroupId
    )
  })
})

describe("runs started by subscribers", () => {
  let service: WorkflowsModuleService
  let engine: Engine
  let listeners: Map<string, ((message: unknown) => unknown)[]>

  beforeEach(async () => {
    listeners = new Map()
    const deliver = (messages: any[]) => {
      // Like the local event bus, subscribers run after `emit` returns.
      void Promise.resolve().then(() => {
        for (const message of messages) {
          listeners.get(message.name)?.forEach((listener) => listener(message))
        }
      })
    }
    const grouped = new Map<string, any[]>()
    const bus = withEventGrouping({
      emit: async (data: any) => deliver(Array.isArray(data) ? data : [data]),
      releaseGroupedEvents: async (groupId: string) => {
        deliver(grouped.get(groupId) ?? [])
        grouped.delete(groupId)
      },
      clearGroupedEvents: async () => {},
    } as unknown as IEventBusModuleService)

    const container = createMedusaContainer()
    container.register(Modules.EVENT_BUS, asValue(bus))
    const store = new MemoryStore()
    const outbox = createOutbox(store, {
      publish: createEventPublisher(() => bus),
      groupOf: (run) => run.context?.eventGroupId as string | undefined,
      releases: (run) => !run.context?.preventReleaseEvents,
    })
    engine = createEngine({ store, outbox })
    service = new WorkflowsModuleService({
      workflowEngine: engine,
      workflowOutbox: outbox,
      sharedContainer: container,
      logger: { error: () => {}, warn: () => {} } as any,
    })
    container.register(Modules.WORKFLOW_ENGINE, asValue(service))
    await service.__hooks.onApplicationStart()
  })

  afterEach(async () => {
    await engine.shutdown({ graceMs: 0 })
  })

  const storedRun = async (workflowId: string, transactionId: string) => {
    for (let tries = 0; tries < 100; tries++) {
      const run = await engine.findRun(workflowId, transactionId)
      if (run) {
        return run
      }
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    throw new Error(`${workflowId} did not run`)
  }

  it.each(["emits without a group", "releases its group"])(
    "are not children of a step that %s",
    async (how) => {
      const id = how === "emits without a group" ? "ungrouped" : "released"
      const subscriberWorkflow = createWorkflow(
        { name: `${id}-subscriber-workflow`, store: true, retentionTime: 60 },
        () =>
          new WorkflowResponse(
            createStep(`${id}-subscriber-step`, async () => {
              return new StepResponse("done")
            })()
          )
      )
      listeners.set(`${id}.event`, [
        () =>
          service.run(subscriberWorkflow, { transactionId: "from-subscriber" }),
      ])
      const emitting = createWorkflow(
        `${id}-emitting`,
        () =>
          new WorkflowResponse(
            createStep(
              `${id}-emit`,
              async (_: void, { container, eventGroupId }) => {
                const eventBus = container.resolve<IEventBusModuleService>(
                  Modules.EVENT_BUS
                )
                if (id === "ungrouped") {
                  await eventBus.emit({ name: `${id}.event`, data: {} })
                } else {
                  await eventBus.emit({
                    name: `${id}.event`,
                    data: {},
                    metadata: { eventGroupId },
                  })
                  await eventBus.releaseGroupedEvents(eventGroupId!)
                }
                await new Promise((resolve) => setTimeout(resolve, 20))
                return new StepResponse("emitted")
              }
            )()
          )
      )
      await service.registerWorkflows([emitting, subscriberWorkflow])

      await service.run(emitting, {})

      const run = await storedRun(
        `${id}-subscriber-workflow`,
        "from-subscriber"
      )
      expect(run.parentRunId ?? null).toBeNull()
      expect(run.parentStepId ?? null).toBeNull()
    }
  )

  it("still links the runs a subscriber's workflow starts from its steps", async () => {
    const inner = createWorkflow(
      { name: "inner", store: true, retentionTime: 60 },
      () =>
        new WorkflowResponse(
          createStep("inner-step", async () => new StepResponse("inner"))()
        )
    )
    const outer = createWorkflow(
      { name: "outer", store: true, retentionTime: 60 },
      () =>
        new WorkflowResponse(
          createStep("outer-step", async () => {
            await service.run(inner, { transactionId: "inner-trx" })
            return new StepResponse("outer")
          })()
        )
    )
    listeners.set("outer.event", [
      () => service.run(outer, { transactionId: "outer-trx" }),
    ])
    const emitting = createWorkflow(
      "outer-emitting",
      () =>
        new WorkflowResponse(
          createStep("outer-emit", async (_: void, { container }) => {
            await container
              .resolve<IEventBusModuleService>(Modules.EVENT_BUS)
              .emit({ name: "outer.event", data: {} })
            await new Promise((resolve) => setTimeout(resolve, 20))
            return new StepResponse("emitted")
          })()
        )
    )
    await service.registerWorkflows([emitting, outer, inner])

    await service.run(emitting, {})

    const outerRun = await storedRun("outer", "outer-trx")
    const innerRun = await storedRun("inner", "inner-trx")
    expect(outerRun.parentRunId ?? null).toBeNull()
    expect(innerRun.parentRunId).toEqual(outerRun.id)
    expect(innerRun.parentStepId).toEqual("outer-step")
  })
})
