import { asValue } from "@medusajs/framework/awilix"
import {
  createMedusaContainer,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow as sdkCreateWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createEngine,
  Engine,
  isFinalRunStatus,
  MemoryStore,
  Notifier,
  NotifierMessage,
} from "@medusajs/workflow-engine"
import { WorkflowsModuleService } from "../services"
import { createWorkflow, useTestEngine } from "./__fixtures__/test-engine"

const engine = useTestEngine()

let count = 0
const nextId = (prefix: string) => `${prefix}-${++count}`

const ofType = (type: string) => expect.objectContaining({ type })

/**
 * A workflow whose first step waits to be completed from outside, then
 * returns what the second step resolves as "marker" from its container.
 */
function waitingWorkflow() {
  const id = nextId("waiting")
  const wait = createStep({ name: `${id}-wait`, async: true }, async () => {})
  const read = createStep(`${id}-read`, async (_, { container }) => {
    return new StepResponse(
      container.resolve("marker", { allowUnregistered: true }) ?? null
    )
  })
  createWorkflow({ name: id, store: true }, () => {
    wait()
    return new WorkflowResponse(read())
  })
  return { id, waitStep: `${id}-wait` }
}

const stepKey = (workflowId: string, transactionId: string, stepId: string) =>
  `${workflowId}:${transactionId}:${stepId}:invoke`

describe("WorkflowsModuleService operations", () => {
  describe("run callbacks", () => {
    it("keeps the first caller's callbacks when a duplicate run is rejected", async () => {
      const { id, waitStep } = waitingWorkflow()
      const first = jest.fn()
      const second = jest.fn()

      await engine.service.run(id, {
        transactionId: "trx",
        events: { onFinish: first },
      })
      await expect(
        engine.service.run(id, {
          transactionId: "trx",
          events: { onFinish: second },
        })
      ).rejects.toEqual(ofType(MedusaError.Types.CONFLICT))

      await engine.service.setStepSuccess({
        idempotencyKey: stepKey(id, "trx", waitStep),
        stepResponse: "done",
      })

      expect(first).toHaveBeenCalledTimes(1)
      expect(second).not.toHaveBeenCalled()
    })

    it("keeps the duplicate run's error message", async () => {
      const { id } = waitingWorkflow()
      await engine.service.run(id, { transactionId: "trx" })

      await expect(
        engine.service.run(id, { transactionId: "trx" })
      ).rejects.toThrow("Transaction already started for transactionId: trx")
    })

    it("drops the callbacks of a step call that fails", async () => {
      const { id, waitStep } = waitingWorkflow()
      const failed = jest.fn()
      const later = jest.fn()

      await expect(
        engine.service.setStepSuccess({
          idempotencyKey: stepKey(id, "missing", waitStep),
          stepResponse: "done",
          options: { events: { onFinish: failed } },
        })
      ).rejects.toEqual(ofType(MedusaError.Types.NOT_FOUND))

      await engine.service.run(id, {
        transactionId: "missing",
        events: { onFinish: later },
      })
      await engine.service.setStepSuccess({
        idempotencyKey: stepKey(id, "missing", waitStep),
        stepResponse: "done",
      })

      expect(later).toHaveBeenCalledTimes(1)
      expect(failed).not.toHaveBeenCalled()
    })
  })

  describe("errors", () => {
    it("rejects a malformed idempotency key as invalid data", async () => {
      await expect(
        engine.service.setStepSuccess({
          idempotencyKey: "not-a-key",
          stepResponse: "done",
        })
      ).rejects.toEqual(ofType(MedusaError.Types.INVALID_DATA))
    })

    it("rejects completing a compensation from outside", async () => {
      const { id, waitStep } = waitingWorkflow()

      await expect(
        engine.service.setStepSuccess({
          idempotencyKey: `${id}:trx:${waitStep}:compensate`,
          stepResponse: "done",
        })
      ).rejects.toEqual(ofType(MedusaError.Types.NOT_ALLOWED))
    })

    it("maps a cancel that is not allowed and does not throw without throwOnError", async () => {
      const id = nextId("failed")
      const done = createStep(
        `${id}-done`,
        async () => new StepResponse("done"),
        async () => {
          throw new Error("compensation failed")
        }
      )
      const failing = createStep(`${id}-failing`, async () => {
        throw new Error("invoke failed")
      })
      createWorkflow({ name: id, store: true, retentionTime: 60 }, () => {
        done()
        failing()
        return new WorkflowResponse(void 0)
      })
      await engine.service.run(id, {
        transactionId: "trx",
        throwOnError: false,
      })

      await expect(
        engine.service.cancel(id, { transactionId: "trx" })
      ).rejects.toEqual(ofType(MedusaError.Types.NOT_ALLOWED))

      const result = await engine.service.cancel(id, {
        transactionId: "trx",
        throwOnError: false,
      })
      expect(result.acknowledgement).toEqual(
        expect.objectContaining({ exists: true, hasFailed: true })
      )
      expect(result.thrownError).toEqual(ofType(MedusaError.Types.NOT_ALLOWED))
      expect(result.errors).toEqual([
        {
          action: id,
          handlerType: "compensate",
          error: result.thrownError,
        },
      ])
    })

    it("fails a step with an error-like response's message and properties", async () => {
      const { id, waitStep } = waitingWorkflow()
      await engine.service.run(id, { transactionId: "trx" })

      const { errors } = await engine.service.setStepFailure({
        idempotencyKey: stepKey(id, "trx", waitStep),
        stepResponse: {
          message: "Payment declined",
          type: MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR,
        },
        options: { throwOnError: false },
      })

      expect(errors[0].error).toEqual(
        expect.objectContaining({
          message: "Payment declined",
          type: MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR,
        })
      )
    })

    it("does not throw for a missing transaction without throwOnError", async () => {
      const { id } = waitingWorkflow()

      const result = await engine.service.cancel(id, {
        transactionId: "missing",
        throwOnError: false,
      })

      expect(result.acknowledgement).toEqual(
        expect.objectContaining({ exists: false })
      )
    })
  })

  describe("options", () => {
    it("returns a step's output as the result with resultFrom", async () => {
      const id = nextId("result-from")
      const first = createStep(`${id}-first`, async () => {
        return new StepResponse("first output")
      })
      const second = createStep(`${id}-second`, async () => {
        return new StepResponse("second output")
      })
      createWorkflow(id, () => {
        first()
        return new WorkflowResponse(second())
      })

      const { result } = await engine.service.run(id, {
        resultFrom: `${id}-first`,
      })

      expect(result).toEqual("first output")
    })

    it("continues the run with the container a step call passes", async () => {
      const { id, waitStep } = waitingWorkflow()
      await engine.service.run(id, { transactionId: "trx" })

      const container = createMedusaContainer()
      container.register("marker", asValue("from the call"))
      const { result } = await engine.service.setStepSuccess({
        idempotencyKey: stepKey(id, "trx", waitStep),
        stepResponse: "done",
        options: { container },
      })

      expect(result).toEqual("from the call")
    })

    it("keeps the first run's container when a duplicate run is rejected", async () => {
      const { id, waitStep } = waitingWorkflow()
      const first = createMedusaContainer()
      first.register("marker", asValue("first"))
      const second = createMedusaContainer()
      second.register("marker", asValue("second"))

      await engine.service.run(id, { transactionId: "trx", container: first })
      await expect(
        engine.service.run(id, { transactionId: "trx", container: second })
      ).rejects.toEqual(ofType(MedusaError.Types.CONFLICT))

      const { result } = await engine.service.setStepSuccess({
        idempotencyKey: stepKey(id, "trx", waitStep),
        stepResponse: "done",
      })

      expect(result).toEqual("first")
    })
  })

  describe("subscribers", () => {
    it("receive errors that keep their message and stack in JSON", async () => {
      const id = nextId("failing")
      const failing = createStep(`${id}-failing`, async () => {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "boom")
      })
      createWorkflow(id, () => {
        failing()
        return new WorkflowResponse(void 0)
      })
      const received: Record<string, any> = {}
      await engine.service.subscribe({
        workflowId: id,
        subscriber: (event: { eventType: string; errors?: unknown[] }) => {
          received[event.eventType] = JSON.parse(JSON.stringify(event.errors))
        },
      })

      await engine.service.run(id, { throwOnError: false })
      await new Promise((resolve) => setImmediate(resolve))

      for (const eventType of ["onStepFailure", "onFinish"]) {
        expect(received[eventType]).toEqual([
          {
            action: `${id}-failing`,
            handlerType: "invoke",
            error: expect.objectContaining({
              message: "boom",
              type: MedusaError.Types.INVALID_DATA,
              stack: expect.any(String),
            }),
          },
        ])
      }
    })
  })

  describe("instances sharing a store", () => {
    const engines: Engine[] = []

    afterEach(async () => {
      await Promise.all(engines.splice(0).map((engine) => engine.shutdown()))
    })

    it("gives a subscriber the result and errors of a run that finished on another instance", async () => {
      const id = nextId("relayed")
      const wait = createStep(
        { name: `${id}-wait`, async: true },
        async () => {}
      )
      const workflow = sdkCreateWorkflow({ name: id, store: true }, () => {
        return new WorkflowResponse(wait())
      })
      const store = new MemoryStore()
      const listeners = new Set<(message: NotifierMessage) => void>()
      const notifier: Notifier = {
        publish: async (message) =>
          listeners.forEach((listener) => listener(message)),
        subscribe: async (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        claimWake: async () => true,
        releaseWake: async () => undefined,
      }
      const instance = async () => {
        const workflowEngine = createEngine({
          store,
          notifier,
          pollIntervalMs: 10,
        })
        engines.push(workflowEngine)
        const container = createMedusaContainer()
        const service = new WorkflowsModuleService({
          workflowEngine,
          sharedContainer: container,
          logger: { error: () => {}, warn: () => {} } as any,
        })
        container.register(Modules.WORKFLOW_ENGINE, asValue(service))
        await service.registerWorkflows([workflow])
        await workflowEngine.boot()
        return service
      }
      const here = await instance()
      const elsewhere = await instance()
      const finished = new Promise<any>((resolve) =>
        here.subscribe({
          workflowId: id,
          transactionId: "trx",
          subscriber: (event: any) => {
            if (event.eventType === "onFinish") {
              resolve(event)
            }
          },
        })
      )

      await here.run(id, { transactionId: "trx" })
      await elsewhere.setStepSuccess({
        idempotencyKey: stepKey(id, "trx", `${id}-wait`),
        stepResponse: "done",
      })

      const event = await finished
      expect(event.result).toEqual("done")
      expect(event.errors).toEqual([])
      expect(event.state).toEqual("done")
    })

    it("does not continue a later run with the container of an earlier run that finished elsewhere", async () => {
      const id = nextId("shared-store")
      let attempts = 0
      const read = createStep(
        { name: `${id}-read`, maxRetries: 1, retryInterval: 0.01 },
        async (_, { container }) => {
          if (++attempts % 2) {
            throw new Error("fails once per run")
          }
          return new StepResponse(
            container.resolve("marker", { allowUnregistered: true }) ?? null
          )
        }
      )
      const workflow = sdkCreateWorkflow({ name: id, store: true }, () => {
        return new WorkflowResponse(read())
      })
      const store = new MemoryStore()
      const instance = async (autoBoot: boolean) => {
        const workflowEngine = createEngine({
          store,
          autoBoot,
          pollIntervalMs: 10,
        })
        engines.push(workflowEngine)
        const container = createMedusaContainer()
        const service = new WorkflowsModuleService({
          workflowEngine,
          sharedContainer: container,
          logger: { error: () => {}, warn: () => {} } as any,
        })
        container.register(Modules.WORKFLOW_ENGINE, asValue(service))
        await service.registerWorkflows([workflow])
        return { workflowEngine, service }
      }
      const requestContainer = (marker: string) => {
        const container = createMedusaContainer()
        container.register("marker", asValue(marker))
        return container
      }
      const finished = async (engine: Engine) => {
        for (;;) {
          const run = await engine.findRun(id, "trx")
          if (run && isFinalRunStatus(run.status)) {
            return run.result
          }
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
      }
      // Claims no timers until booted, so its runs continue elsewhere.
      const here = await instance(false)
      const elsewhere = await instance(true)
      await elsewhere.workflowEngine.boot()

      await here.service.run(id, {
        transactionId: "trx",
        container: requestContainer("first"),
      })
      expect(await finished(elsewhere.workflowEngine)).toEqual(null)
      await elsewhere.workflowEngine.shutdown()

      await here.service.run(id, {
        transactionId: "trx",
        container: requestContainer("second"),
      })
      await here.workflowEngine.boot()

      expect(await finished(here.workflowEngine)).not.toEqual("first")
    })
  })

  describe("application start", () => {
    it("logs a failed legacy check without failing startup", async () => {
      const warn = jest.fn()
      const workflowEngine = createEngine()
      const service = new WorkflowsModuleService({
        workflowEngine,
        logger: { error: () => {}, warn } as any,
        workflowEngineLifecycle: {
          checkLegacyExecutions: async () => {
            throw new Error("relation does not exist")
          },
        },
      })

      try {
        await expect(
          service.__hooks.onApplicationStart()
        ).resolves.toBeUndefined()
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining("relation does not exist")
        )
      } finally {
        await workflowEngine.shutdown()
      }
    })
  })

  describe("shutdown", () => {
    it("closes the engine pool after the engine stops", async () => {
      const order: string[] = []
      const workflowEngine = createEngine()
      jest.spyOn(workflowEngine, "shutdown").mockImplementation(async () => {
        order.push("engine")
      })
      const service = new WorkflowsModuleService({
        workflowEngine,
        logger: { error: () => {}, warn: () => {} } as any,
        workflowEngineLifecycle: {
          close: async () => {
            order.push("pool")
          },
        },
      })

      await service.__hooks.onApplicationShutdown()

      expect(order).toEqual(["engine", "pool"])
    })

    it("logs a pool close failure after the engine has stopped", async () => {
      const warn = jest.fn()
      const workflowEngine = createEngine()
      jest.spyOn(workflowEngine, "shutdown").mockImplementation(async () => {})
      const service = new WorkflowsModuleService({
        workflowEngine,
        logger: { error: () => {}, warn } as any,
        workflowEngineLifecycle: {
          close: async () => {
            throw new Error("pool gone")
          },
        },
      })

      await expect(
        service.__hooks.onApplicationShutdown()
      ).resolves.toBeUndefined()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("pool gone"))
    })
  })
})

describe("retryCompensation", () => {
  it("reverts again the steps that failed to revert", async () => {
    const id = nextId("revert")
    let canRevert = false
    const revertible = createStep(
      `${id}-revertible`,
      async () => new StepResponse("done"),
      async () => {
        if (!canRevert) {
          throw new Error("cannot revert")
        }
      }
    )
    const fail = createStep(`${id}-fail`, async () => {
      throw new Error("broken")
    })
    createWorkflow({ name: id, retentionTime: 60 }, () => {
      revertible()
      fail()
      return new WorkflowResponse(undefined)
    })
    await engine.service.run(id, { transactionId: "trx", throwOnError: false })
    const status = async () =>
      (
        await engine.service.retrieveWorkflowExecution({
          workflow_id: id,
          transaction_id: "trx",
        })
      ).status

    expect(await status()).toEqual("failed")
    const failedAgain = await engine.service.retryCompensation(id, {
      transactionId: "trx",
      throwOnError: false,
    })
    expect(failedAgain.acknowledgement.hasFailed).toBe(true)

    canRevert = true
    const { acknowledgement } = await engine.service.retryCompensation(id, {
      transactionId: "trx",
    })
    expect(acknowledgement.hasFailed).toBe(false)
    expect(await status()).toEqual("compensated")

    await expect(
      engine.service.retryCompensation(id, { transactionId: "trx" })
    ).rejects.toEqual(ofType(MedusaError.Types.NOT_ALLOWED))
  })
})

describe("listWorkflowJobs", () => {
  it("lists scheduled workflows with their last kept run", async () => {
    const id = nextId("job")
    const step = createStep(`${id}-step`, async () => new StepResponse("done"))
    const job = sdkCreateWorkflow(
      {
        name: id,
        retentionTime: 60,
        schedule: { interval: 20, numberOfExecutions: 1 },
      },
      () => {
        step()
        return new WorkflowResponse(undefined)
      }
    )
    await engine.service.registerWorkflows([job])
    await engine.service.__hooks.onApplicationStart()

    let jobs = await engine.service.listWorkflowJobs()
    for (let i = 0; i < 100 && !jobs[0]?.last_execution?.status; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      jobs = await engine.service.listWorkflowJobs()
    }

    expect(jobs).toEqual([
      expect.objectContaining({
        workflow_id: id,
        cron: null,
        interval: 20,
        number_of_executions: 1,
        remaining_executions: 0,
        next_run_at: null,
        last_run_at: expect.any(Date),
        last_execution: {
          id: expect.any(String),
          status: expect.stringMatching(/running|succeeded/),
        },
      }),
    ])
  })
})
