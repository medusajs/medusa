import { Modules } from "@medusajs/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(300000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    let container
    let order
    let salesChannel

    const loginWithPolicies = async (email: string, keys: string[]) => {
      const rbacModule = container.resolve(Modules.RBAC)
      const policies = await rbacModule.listRbacPolicies({ key: keys })
      const [role] = await rbacModule.createRbacRoles([{ name: email }])

      await rbacModule.createRbacRolePolicies(
        policies.map((policy) => ({ role_id: role.id, policy_id: policy.id }))
      )

      await createAdminUser(
        dbConnection,
        { headers: { "x-medusa-access-token": "test_token" } },
        container,
        { email, roles: [role.id] }
      )

      const login = await api.post("/auth/user/emailpass", {
        email,
        password: "somepassword",
      })

      return { headers: { authorization: `Bearer ${login.data.token}` } }
    }

    beforeEach(async () => {
      container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)

      const seeded = await createOrderSeeder({ api, container })
      order = seeded.order
      salesChannel = seeded.salesChannel

      await api.post(
        "/admin/order-edits",
        { order_id: order.id, description: "Edit" },
        adminHeaders
      )
    })

    afterAll(() => {
      delete process.env.ENABLE_RBAC_MODULE
    })

    describe("GET /admin/orders/:id/changes", () => {
      it("should strip relations the actor cannot read", async () => {
        const headers = await loginWithPolicies("order-change-reader@test.com", [
          "order:read",
          "order_change:read",
        ])

        const fields = "id,order.id,*order.sales_channel"

        const allowed = await api.get(
          `/admin/orders/${order.id}/changes?fields=${fields}`,
          adminHeaders
        )

        expect(allowed.data.order_changes[0].order.sales_channel).toEqual(
          expect.objectContaining({ id: salesChannel.id })
        )

        const response = await api.get(
          `/admin/orders/${order.id}/changes?fields=${fields}`,
          headers
        )

        expect(response.status).toEqual(200)
        expect(response.data.order_changes).toHaveLength(1)
        expect(response.data.order_changes[0].order.id).toEqual(order.id)
        expect(response.data.order_changes[0].order).not.toHaveProperty(
          "sales_channel"
        )
      })
    })

    describe("GET /admin/orders/:id/line-items", () => {
      it("should strip the fields of order items the actor cannot read", async () => {
        const headers = await loginWithPolicies("order-reader@test.com", [
          "order:read",
        ])

        const response = await api.get(
          `/admin/orders/${order.id}/line-items?fields=id,quantity,*item`,
          headers
        )

        expect(response.status).toEqual(200)
        expect(response.data.order_items).toHaveLength(1)
        expect(response.data.order_items[0]).not.toHaveProperty("quantity")
        expect(response.data.order_items[0]).not.toHaveProperty("item")
      })

      it("should return the fields of order items the actor can read", async () => {
        const headers = await loginWithPolicies("order-item-reader@test.com", [
          "order:read",
          "order_item:read",
        ])

        const response = await api.get(
          `/admin/orders/${order.id}/line-items?fields=id,quantity,*item`,
          headers
        )

        expect(response.status).toEqual(200)
        expect(response.data.order_items).toEqual([
          expect.objectContaining({
            quantity: 1,
            item: expect.objectContaining({ id: expect.any(String) }),
          }),
        ])
      })
    })
  },
})
