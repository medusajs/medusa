import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

const IMPORT_ROUTES = [
  "/admin/products/import",
  "/admin/products/imports",
  "/admin/products/import/fake-transaction/confirm",
  "/admin/products/imports/fake-transaction/confirm",
]

const PRODUCT_POLICIES = ["product:read", "product:create", "product:update"]
const NESTED_POLICIES = [
  "product_variant:create",
  "product_variant:update",
  "product_variant:delete",
  "sales_channel:update",
]

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Product import with RBAC", () => {
      const productEditorHeaders = { headers: {} }
      const catalogEditorHeaders = { headers: {} }

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [productEditor, catalogEditor] = await rbacModule.createRbacRoles(
          [{ name: "Product Editor" }, { name: "Catalog Editor" }]
        )
        const policies = await rbacModule.listRbacPolicies({
          key: [...PRODUCT_POLICIES, ...NESTED_POLICIES],
        })
        const policyId = (key: string) =>
          policies.find((policy) => policy.key === key)!.id

        await rbacModule.createRbacRolePolicies([
          ...PRODUCT_POLICIES.map((key) => ({
            role_id: productEditor.id,
            policy_id: policyId(key),
          })),
          ...[...PRODUCT_POLICIES, ...NESTED_POLICIES].map((key) => ({
            role_id: catalogEditor.id,
            policy_id: policyId(key),
          })),
        ])

        await createAdminUser(dbConnection, productEditorHeaders, container, {
          email: "product-editor@medusa.js",
          roles: [productEditor.id],
        })
        await createAdminUser(dbConnection, catalogEditorHeaders, container, {
          email: "catalog-editor@medusa.js",
          roles: [catalogEditor.id],
        })
      })

      it.each(IMPORT_ROUTES)(
        "forbids POST %s without the product variant and sales channel policies",
        async (route) => {
          const error = await api
            .post(route, {}, productEditorHeaders)
            .catch((e) => e)

          expect(error.response.status).toEqual(403)
          expect(error.response.data.message).toContain("product_variant")
        }
      )

      it.each(IMPORT_ROUTES)(
        "authorizes POST %s with the product variant and sales channel policies",
        async (route) => {
          const response = await api
            .post(route, {}, catalogEditorHeaders)
            .catch((e) => e.response)

          expect(response.status).not.toEqual(403)
        }
      )
    })
  },
})
