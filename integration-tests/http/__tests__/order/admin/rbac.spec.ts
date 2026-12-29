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
    describe("POST /admin/orders/:id/payment-sessions/authorize with RBAC", () => {
      const orderManagerHeaders = { headers: {} }
      let order
      let paymentSessionId

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [orderManager] = await rbacModule.createRbacRoles([
          { name: "Order Manager" },
        ])
        const policies = await rbacModule.listRbacPolicies({
          key: ["order:read", "order:update"],
        })

        await rbacModule.createRbacRolePolicies(
          policies.map((policy) => ({
            role_id: orderManager.id,
            policy_id: policy.id,
          }))
        )

        await createAdminUser(dbConnection, orderManagerHeaders, container, {
          email: "order-manager@medusa.js",
          roles: [orderManager.id],
        })

        order = (await createOrderSeeder({ api, container })).order

        const { data } = await api.get(
          `/admin/orders/${order.id}?fields=id,*payment_collections.payment_sessions`,
          adminHeaders
        )
        paymentSessionId =
          data.order.payment_collections[0].payment_sessions[0].id
      })

      it("forbids authorizing a payment session without payment_collection:update", async () => {
        const response = await api
          .post(
            `/admin/orders/${order.id}/payment-sessions/authorize`,
            { payment_session_id: paymentSessionId },
            orderManagerHeaders
          )
          .catch((e) => e.response)

        expect(response.status).toEqual(403)
      })
    })
  },
})
