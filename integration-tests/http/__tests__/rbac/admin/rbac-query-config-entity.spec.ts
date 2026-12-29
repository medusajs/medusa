import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import { getPricelistFixture } from "../../../../helpers/fixtures"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("RBAC field filtering on routes returning related entities", () => {
      let seeder

      const loginWithPolicies = async (keys: string[]) => {
        const container = getContainer()
        const headers = { headers: {} }
        const rbacModule = container.resolve(Modules.RBAC)

        const [role] = await rbacModule.createRbacRoles([
          { name: "Restricted" },
        ])
        const policies = await rbacModule.listRbacPolicies({ key: keys })
        expect(policies).toHaveLength(keys.length)

        await rbacModule.createRbacRolePolicies(
          policies.map((policy) => ({
            role_id: role.id,
            policy_id: policy.id,
          }))
        )
        await createAdminUser(dbConnection, headers, container, {
          email: "restricted@medusa.js",
          roles: [role.id],
        })

        return headers
      }

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)
        seeder = await createOrderSeeder({ api, container })
      })

      it("removes relations of the order the role can't read from order line items", async () => {
        const headers = await loginWithPolicies([
          "order:read",
          "order_item:read",
        ])
        const url = `/admin/orders/${seeder.order.id}/line-items?fields=id,order.id,order.customer.id,order.sales_channel.id`

        const full = (await api.get(url, adminHeaders)).data.order_items[0]
        expect(full.order.customer.id).toEqual(expect.any(String))
        expect(full.order.sales_channel.id).toEqual(expect.any(String))

        const restricted = (await api.get(url, headers)).data.order_items[0]
        expect(restricted.order.id).toEqual(seeder.order.id)
        expect(restricted.order.customer).toBeUndefined()
        expect(restricted.order.sales_channel).toBeUndefined()
      })

      it("removes relations the role can't read from price list prices", async () => {
        const headers = await loginWithPolicies([
          "price_list:read",
          "price:read",
        ])
        const priceList = (
          await api.post(
            "/admin/price-lists",
            getPricelistFixture({
              prices: [
                {
                  amount: 100,
                  currency_code: "usd",
                  variant_id: seeder.product.variants[0].id,
                },
              ],
            }),
            adminHeaders
          )
        ).data.price_list
        const url = `/admin/price-lists/${priceList.id}/prices?fields=id,price_set.variant.id`

        const full = (await api.get(url, adminHeaders)).data.prices[0]
        expect(full.price_set.variant.id).toEqual(seeder.product.variants[0].id)

        const restricted = (await api.get(url, headers)).data.prices[0]
        expect(restricted.id).toEqual(full.id)
        expect(restricted.price_set?.variant).toBeUndefined()
      })

      it("removes regions the role can't read from payment providers", async () => {
        const headers = await loginWithPolicies(["payment:read"])
        const url = `/admin/payments/payment-providers?fields=id,regions.id`
        const findProvider = ({ data }) =>
          data.payment_providers.find(({ id }) => id === "pp_system_default")

        const full = findProvider(await api.get(url, adminHeaders))
        expect(full.regions[0].id).toEqual(seeder.region.id)

        const restricted = findProvider(await api.get(url, headers))
        expect(restricted.id).toEqual("pp_system_default")
        expect(restricted.regions).toBeUndefined()
      })

      it("removes relations the role can't read from batched shipping option rules", async () => {
        const headers = await loginWithPolicies([
          "shipping_option:read",
          "shipping_option:update",
          "stock_location:update",
        ])
        const addRule = async (attribute, requestHeaders) =>
          (
            await api.post(
              `/admin/shipping-options/${seeder.shippingOption.id}/rules/batch?fields=id,shipping_option.id,shipping_option.shipping_profile.name`,
              { create: [{ attribute, operator: "eq", value: "true" }] },
              requestHeaders
            )
          ).data.created[0]

        const full = await addRule("first", adminHeaders)
        expect(full.shipping_option.shipping_profile.name).toEqual(
          expect.any(String)
        )

        const restricted = await addRule("second", headers)
        expect(restricted.shipping_option.id).toEqual(seeder.shippingOption.id)
        expect(restricted.shipping_option.shipping_profile).toBeUndefined()
      })
    })
  },
})
