import {
  setAuthAppMetadataStep,
  setAuthAppMetadataWorkflow,
} from "@medusajs/core-flows"
import { IAuthModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  WorkflowData,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../helpers/create-admin-user"

jest.setTimeout(100000)

const failAfterLinkStep = createStep(
  "fail-after-set-auth-app-metadata",
  async () => {
    throw new Error("Failing after the actor was linked")
  }
)

const linkCustomerThenFailWorkflow = createWorkflow(
  "link-customer-then-fail",
  (input: WorkflowData<{ authIdentityId: string; customerId: string }>) => {
    setAuthAppMetadataStep({
      authIdentityId: input.authIdentityId,
      actorType: "customer",
      value: input.customerId,
    })

    failAfterLinkStep()
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, dbUtils }) => {
    let container
    let authModule: IAuthModuleService

    beforeAll(async () => {
      container = getContainer()
      authModule = container.resolve(Modules.AUTH)

      await createAdminUser(dbConnection, adminHeaders, container)
      await dbUtils.snapshot()
    })

    describe("setAuthAppMetadataStep compensation", () => {
      it("clears the actor key on rollback and allows linking again", async () => {
        const email = "compensation@medusa.js"
        const authIdentity = await authModule.createAuthIdentities({
          provider_identities: [
            {
              provider: "emailpass",
              entity_id: email,
              user_metadata: { email },
            },
          ],
        })

        const { errors } = await linkCustomerThenFailWorkflow(
          container
        ).run({
          input: {
            authIdentityId: authIdentity.id,
            customerId: "cus_first",
          },
          throwOnError: false,
        })

        expect(errors.length).toBeGreaterThan(0)

        const rolledBack = await authModule.retrieveAuthIdentity(
          authIdentity.id
        )
        expect(rolledBack.app_metadata?.customer_id).toEqual(null)

        await setAuthAppMetadataWorkflow(container).run({
          input: {
            authIdentityId: authIdentity.id,
            actorType: "customer",
            value: "cus_second",
          },
        })

        const relinked = await authModule.retrieveAuthIdentity(
          authIdentity.id
        )
        expect(relinked.app_metadata?.customer_id).toEqual("cus_second")
      })
    })
  },
})
