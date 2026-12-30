import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("POST /admin/fulfillment-sets/:id/service-zones with RBAC", () => {
      const creatorHeaders = { headers: {} }
      const editorHeaders = { headers: {} }
      let fulfillmentSetId: string

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [creator, editor] = await rbacModule.createRbacRoles([
          { name: "Fulfillment Set Creator" },
          { name: "Fulfillment Set Editor" },
        ])

        const sharedKeys = [
          "fulfillment_set:read",
          "service_zone:read",
          "service_zone:create",
          "stock_location:update",
        ]
        const policies = await rbacModule.listRbacPolicies({
          key: [
            ...sharedKeys,
            "fulfillment_set:create",
            "fulfillment_set:update",
          ],
        })
        const policyId = (key: string) =>
          policies.find((policy) => policy.key === key)!.id

        await rbacModule.createRbacRolePolicies([
          ...[...sharedKeys, "fulfillment_set:create"].map((key) => ({
            role_id: creator.id,
            policy_id: policyId(key),
          })),
          ...[...sharedKeys, "fulfillment_set:update"].map((key) => ({
            role_id: editor.id,
            policy_id: policyId(key),
          })),
        ])

        await createAdminUser(dbConnection, creatorHeaders, container, {
          email: "fulfillment-set-creator@medusa.js",
          roles: [creator.id],
        })
        await createAdminUser(dbConnection, editorHeaders, container, {
          email: "fulfillment-set-editor@medusa.js",
          roles: [editor.id],
        })

        const stockLocation = (
          await api.post(
            `/admin/stock-locations`,
            { name: "test location" },
            adminHeaders
          )
        ).data.stock_location

        fulfillmentSetId = (
          await api.post(
            `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=id,*fulfillment_sets`,
            { name: "Fulfillment Set", type: "shipping" },
            adminHeaders
          )
        ).data.stock_location.fulfillment_sets[0].id
      })

      const serviceZone = {
        name: "EU",
        geo_zones: [{ type: "country", country_code: "fr" }],
      }

      it("forbids adding a service zone without fulfillment_set:update", async () => {
        const error = await api
          .post(
            `/admin/fulfillment-sets/${fulfillmentSetId}/service-zones`,
            serviceZone,
            creatorHeaders
          )
          .catch((e) => e)

        expect(error.response.status).toEqual(403)
      })

      it("allows adding a service zone with fulfillment_set:update", async () => {
        const response = await api.post(
          `/admin/fulfillment-sets/${fulfillmentSetId}/service-zones`,
          serviceZone,
          editorHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.fulfillment_set.service_zones).toEqual([
          expect.objectContaining({ name: "EU" }),
        ])
      })
    })
  },
})
