import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("POST /admin/payment-collections/:id/mark-as-paid with RBAC", () => {
      const withoutCaptureHeaders = { headers: {} }
      const withCaptureHeaders = { headers: {} }
      let order
      let collection

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [withoutCapture, withCapture] = await rbacModule.createRbacRoles(
          [{ name: "Payment Collection Manager" }, { name: "Payment Capturer" }]
        )
        const baseKeys = [
          "payment_collection:read",
          "payment_collection:update",
          "order:read",
          "order:update",
        ]
        const policies = await rbacModule.listRbacPolicies({
          key: [...baseKeys, "capture:create"],
        })
        const policyId = (key: string) =>
          policies.find((policy) => policy.key === key)!.id

        await rbacModule.createRbacRolePolicies([
          ...baseKeys.map((key) => ({
            role_id: withoutCapture.id,
            policy_id: policyId(key),
          })),
          ...[...baseKeys, "capture:create"].map((key) => ({
            role_id: withCapture.id,
            policy_id: policyId(key),
          })),
        ])

        await createAdminUser(dbConnection, withoutCaptureHeaders, container, {
          email: "payment-collection-manager@medusa.js",
          roles: [withoutCapture.id],
        })
        await createAdminUser(dbConnection, withCaptureHeaders, container, {
          email: "payment-capturer@medusa.js",
          roles: [withCapture.id],
        })

        order = (await createOrderSeeder({ api, container })).order
        collection = (
          await api.post(
            "/admin/payment-collections",
            { order_id: order.id, amount: 100 },
            adminHeaders
          )
        ).data.payment_collection
      })

      it("forbids marking a payment collection as paid without capture:create", async () => {
        const response = await api
          .post(
            `/admin/payment-collections/${collection.id}/mark-as-paid`,
            { order_id: order.id },
            withoutCaptureHeaders
          )
          .catch((e) => e.response)

        expect(response.status).toEqual(403)

        const { data } = await api.get(
          `/admin/orders/${order.id}?fields=id,*payment_collections.payments`,
          adminHeaders
        )
        const payments = data.order.payment_collections.find(
          (pc) => pc.id === collection.id
        ).payments
        expect(payments).toEqual([])
      })

      it("marks a payment collection as paid with capture:create", async () => {
        const response = await api.post(
          `/admin/payment-collections/${collection.id}/mark-as-paid`,
          { order_id: order.id },
          withCaptureHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.payment_collection).toEqual(
          expect.objectContaining({ status: "completed" })
        )
      })
    })
  },
})
