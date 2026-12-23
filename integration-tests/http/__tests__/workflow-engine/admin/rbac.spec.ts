import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer, dbUtils }) => {
    const readerHeaders = { headers: { ...adminHeaders.headers } }
    const noAccessHeaders = { headers: { ...adminHeaders.headers } }
    const allOperationsHeaders = { headers: { ...adminHeaders.headers } }

    const statusOf = (request: Promise<{ status: number }>) =>
      request
        .then((response) => response.status)
        .catch((error) => error.response.status)

    const run = (headers: typeof adminHeaders) =>
      api.post("/admin/workflows-executions/nope/run", {}, headers)

    beforeAll(async () => {
      const container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)

      const rbacModule = container.resolve(Modules.RBAC)

      // Find or create each `resource:operation` policy by key.
      const policiesFor = (keys: string[]) =>
        Promise.all(
          keys.map(async (key) => {
            const [existing] = await rbacModule.listRbacPolicies({ key })
            if (existing) {
              return existing
            }
            const [resource, operation] = key.split(":")
            const [created] = await rbacModule.createRbacPolicies([
              { key, resource, operation, name: key },
            ])
            return created
          })
        )

      const createUserWith = async (
        name: string,
        headers: typeof adminHeaders,
        keys: string[]
      ) => {
        const policies = await policiesFor(keys)
        const role = await rbacModule.createRbacRoles({ name })
        await rbacModule.createRbacRolePolicies(
          policies.map((policy) => ({ role_id: role.id, policy_id: policy.id }))
        )
        await createAdminUser(dbConnection, headers, container, {
          email: `${name.toLowerCase().replace(/ /g, "-")}@medusa.js`,
          roles: [role.id],
        })
      }

      await createUserWith("Workflow Reader", readerHeaders, [
        "workflow_execution:read",
      ])
      await createUserWith("No Access", noAccessHeaders, ["product:read"])
      await createUserWith("All Operations", allOperationsHeaders, [
        "*:read",
        "*:create",
        "*:update",
        "*:delete",
      ])

      await dbUtils.snapshot()
    })

    afterAll(async () => {
      delete process.env.ENABLE_RBAC_MODULE
    })

    describe("managing executions", () => {
      const paths = [
        "/admin/workflows-executions/nope/cancel",
        "/admin/workflows-executions/nope/compensation/retry",
      ]

      it.each(paths)("forbids a read-only role on %s", async (path) => {
        const body = { transaction_id: "trx" }
        expect(await statusOf(api.post(path, body, readerHeaders))).toEqual(403)
        expect(
          await statusOf(api.post(path, body, allOperationsHeaders))
        ).not.toEqual(403)
      })

      it("requires workflow_execution:read to list jobs", async () => {
        const list = (headers: typeof adminHeaders) =>
          statusOf(api.get("/admin/workflow-jobs", headers))

        expect(await list(noAccessHeaders)).toEqual(403)
        expect(await list(readerHeaders)).not.toEqual(403)
      })
    })

    describe("POST /admin/workflows-executions/:workflow_id/run", () => {
      it("forbids a role holding workflow_execution:read", async () => {
        expect(await statusOf(run(readerHeaders))).toEqual(403)
      })

      it("forbids a role holding every operation wildcard but not `*:*`", async () => {
        expect(await statusOf(run(allOperationsHeaders))).toEqual(403)
      })

      it("lets a super admin past the policy check", async () => {
        expect(await statusOf(run(adminHeaders))).not.toEqual(403)
      })
    })
  },
})
