import { IWorkflowEngineService } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(300000)

const env = { MEDUSA_FF_WORKFLOW_ENGINE_V2: true }

medusaIntegrationTestRunner({
  env,
  testSuite: ({ dbConnection, getContainer, api }) => {
    let engine: IWorkflowEngineService
    let canRevert = false

    const post = (path: string, transactionId: string) =>
      api.post(
        `/admin/workflows-executions/${path}`,
        { transaction_id: transactionId },
        adminHeaders
      )
    const list = async (query: string) =>
      (
        await api.get(
          `/admin/workflows-executions?fields=%2Bstatus,%2Bfinished_at&${query}`,
          adminHeaders
        )
      ).data.workflow_executions

    beforeEach(async () => {
      const container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)
      engine = container.resolve(Modules.WORKFLOW_ENGINE)
      canRevert = false

      const revertible = createStep(
        "manage-revertible",
        async () => new StepResponse("done"),
        async () => {
          if (!canRevert) {
            throw new Error("cannot revert")
          }
        }
      )
      const fail = createStep("manage-fail", async () => {
        throw new Error("broken")
      })
      const wait = createStep({ name: "manage-wait", async: true }, () => {})
      const job = createStep("manage-job", async () => new StepResponse("ok"))

      await engine.registerWorkflows([
        createWorkflow({ name: "manage-failing", retentionTime: 60 }, () => {
          revertible()
          fail()
          return new WorkflowResponse(void 0)
        }),
        createWorkflow({ name: "manage-waiting", retentionTime: 60 }, () => {
          wait()
          return new WorkflowResponse(void 0)
        }),
        createWorkflow(
          { name: "manage-scheduled", schedule: "0 0 1 1 *" },
          () => {
            job()
            return new WorkflowResponse(void 0)
          }
        ),
      ])
    })

    it("cancels a waiting execution", async () => {
      await engine.run("manage-waiting", { transactionId: "trx" })
      const [waiting] = await list("status=waiting")
      expect(waiting).toEqual(
        expect.objectContaining({ status: "waiting", finished_at: null })
      )

      const { data } = await post("manage-waiting/cancel", "trx")
      expect(data.acknowledgement.hasFailed).toBe(false)

      const [cancelled] = await list("status[]=cancelled&status[]=failed")
      expect(cancelled).toEqual(
        expect.objectContaining({
          id: waiting.id,
          state: "reverted",
          status: "cancelled",
          finished_at: expect.any(String),
        })
      )
      expect(await list("status=waiting")).toEqual([])
    })

    it("responds with 404 when there is nothing to cancel", async () => {
      const { response } = await post("manage-waiting/cancel", "nope").catch(
        (e) => e
      )
      expect(response.status).toEqual(404)
    })

    it("retries failed compensations", async () => {
      await engine.run("manage-failing", {
        transactionId: "trx",
        throwOnError: false,
      })
      expect(await list("status=failed")).toHaveLength(1)

      const cancel = await post("manage-failing/cancel", "trx").catch((e) => e)
      expect(cancel.response.status).toEqual(400)

      canRevert = true
      const { data } = await post("manage-failing/compensation/retry", "trx")
      expect(data.acknowledgement.hasFailed).toBe(false)
      expect(await list("status=compensated")).toHaveLength(1)
    })

    it("rejects a status that does not exist", async () => {
      const { response } = await list("status=nope").catch((e) => e)
      expect(response.status).toEqual(400)
    })

    it("lists jobs", async () => {
      let jobs: any[] = []
      for (let i = 0; i < 50 && !jobs.length; i++) {
        const { data } = await api.get("/admin/workflow-jobs", adminHeaders)
        jobs = data.workflow_jobs.filter(
          (job) => job.workflow_id === "manage-scheduled"
        )
        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      expect(jobs).toEqual([
        expect.objectContaining({
          cron: "0 0 1 1 *",
          interval: null,
          concurrency: "forbid",
          next_run_at: expect.any(String),
          last_run_at: null,
          last_execution: null,
        }),
      ])
    })
  },
})
