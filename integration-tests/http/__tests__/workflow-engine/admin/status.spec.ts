import { IWorkflowEngineService } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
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

      const wait = createStep({ name: "manage-wait", async: true }, () => {})

      await engine.registerWorkflows([
        createWorkflow({ name: "manage-waiting", retentionTime: 60 }, () => {
          wait()
          return new WorkflowResponse(void 0)
        }),
      ])
    })

    it("filters by status and returns the fields of the engine", async () => {
      await engine.run("manage-waiting", { transactionId: "trx" })
      const [waiting] = await list("status=waiting")
      expect(waiting).toEqual(
        expect.objectContaining({ status: "waiting", finished_at: null })
      )

      await engine.cancel("manage-waiting", { transactionId: "trx" })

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

    it("rejects a status that does not exist", async () => {
      const { response } = await list("status=nope").catch((e) => e)
      expect(response.status).toEqual(400)
    })
  },
})
