import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(100000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Admin translations with RBAC", () => {
      const otherHeaders = { headers: {} }

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const role = await rbacModule.createRbacRoles({ name: "store-reader" })
        const [policy] = await rbacModule.listRbacPolicies({
          key: "store:read",
        })
        await rbacModule.createRbacRolePolicies([
          { role_id: role.id, policy_id: policy.id },
        ])
        await createAdminUser(dbConnection, otherHeaders, container, {
          email: "store-reader@medusa.js",
          roles: [role.id],
        })
      })

      it("forbids reading translations without translation policies, whatever the path's case", async () => {
        const paths = [
          "/admin/translations",
          "/admin/TRANSLATIONS",
          "/admin/Translations/statistics?locales=fr-FR&entity_types=product",
          "/admin/translations/Entities?type=product",
          "/admin/translations/settings",
          "/admin/TRANSLATIONS/SETTINGS",
        ]

        const statuses: Record<string, number> = {}
        for (const path of paths) {
          statuses[path] = (
            await api.get(path, otherHeaders).catch((e) => e.response)
          ).status
        }

        expect(statuses).toEqual(
          Object.fromEntries(paths.map((path) => [path, 403]))
        )
      })
    })
  },
})
