import { IWorkflowEngineService } from "@medusajs/framework/types"
import { Modules, TransactionState } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import {
  retryIntervalStep1InvokeMock,
  workflowRetryInterval,
  workflowRetryIntervalId,
} from "../__fixtures__/workflow_retry_interval"
import {
  retryIntervalStep1InvokeMock as syncStep1InvokeMock,
  workflowRetryIntervalId as syncWorkflowId,
  workflowSyncRetryInterval,
} from "../__fixtures__/workflow_sync_retry_interval"
import { testStore } from "../utils/store"

jest.setTimeout(30000)

// Retries and async steps still run on time with an hour between polls.
moduleIntegrationTestRunner<IWorkflowEngineService>({
  moduleName: Modules.WORKFLOW_ENGINE,
  resolve: __dirname + "/../..",
  moduleOptions: {
    quietWhenIdle: true,
    recovery: false,
    pollIntervalMs: 60 * 60_000,
    handlePollIntervalMs: 100,
    ...testStore,
  },
  testSuite: ({ service: workflowOrcModule }) => {
    describe("Quiet when idle", () => {
      beforeEach(async () => {
        jest.clearAllMocks()
        await workflowOrcModule.registerWorkflows([
          workflowRetryInterval,
          workflowSyncRetryInterval,
        ])
      })

      afterEach(async () => {
        await (workflowOrcModule as any).engine_.shutdown({ graceMs: 0 })
      })

      it("retries a sync step at its retry interval", async () => {
        const { transaction } = await workflowOrcModule.run(syncWorkflowId, {
          input: { attemptToSucceedOn: 3 },
          throwOnError: false,
        })

        expect(transaction.getState()).toEqual(TransactionState.DONE)
        expect(syncStep1InvokeMock).toHaveBeenCalledTimes(3)
      })

      it("retries an async step at its retry interval", async () => {
        const finished = new Promise<{ errors: unknown[] }>((resolve) => {
          workflowOrcModule.subscribe({
            workflowId: workflowRetryIntervalId,
            subscriber: async (data) => {
              if (data.eventType === "onFinish") {
                resolve({ errors: data.errors })
              }
            },
          })
        })

        await workflowOrcModule.run(workflowRetryIntervalId, {
          input: { attemptToSucceedOn: 3 },
          throwOnError: false,
        })
        const { errors } = await finished

        expect(errors ?? []).toHaveLength(0)
        expect(retryIntervalStep1InvokeMock).toHaveBeenCalledTimes(3)
      })
    })
  },
})
