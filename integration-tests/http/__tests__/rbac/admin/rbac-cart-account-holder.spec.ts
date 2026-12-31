import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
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
    describe("RBAC field filtering of carts and account holders", () => {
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

      afterAll(() => {
        delete process.env.ENABLE_RBAC_MODULE
      })

      it("removes carts from regions unless the role can read them", async () => {
        const url = `/admin/regions/${seeder.region.id}?fields=id,carts.email,carts.shipping_address.*,carts.items.*`

        const full = (await api.get(url, adminHeaders)).data.region
        expect(full.carts[0].email).toEqual(seeder.cart.email)

        const restricted = (
          await api.get(url, await loginWithPolicies(["region:read"]))
        ).data.region
        expect(restricted.id).toEqual(seeder.region.id)
        expect(restricted.carts).toBeUndefined()
      })

      it("returns carts from regions to a role with cart:read", async () => {
        const { region } = (
          await api.get(
            `/admin/regions/${seeder.region.id}?fields=id,carts.email`,
            await loginWithPolicies(["region:read", "cart:read"])
          )
        ).data

        expect(region.carts[0].email).toEqual(seeder.cart.email)
      })

      it("removes the cart behind a variant's cart items", async () => {
        const url = `/admin/product-variants?id=${seeder.product.variants[0].id}&fields=id,cart_items.cart.email`

        const full = (await api.get(url, adminHeaders)).data.variants[0]
        expect(full.cart_items[0].cart.email).toEqual(seeder.cart.email)

        const restricted = (
          await api.get(url, await loginWithPolicies(["product_variant:read"]))
        ).data.variants[0]
        expect(restricted.id).toEqual(full.id)
        expect(restricted.cart_items?.[0]?.cart).toBeUndefined()
      })

      it("removes shipping options from an order's shipping methods", async () => {
        const url = `/admin/orders/${seeder.order.id}?fields=id,shipping_methods.name,shipping_methods.shipping_option.name`

        const full = (await api.get(url, adminHeaders)).data.order
        expect(full.shipping_methods[0].shipping_option.name).toEqual(
          seeder.shippingOption.name
        )

        const restricted = (
          await api.get(url, await loginWithPolicies(["order:read"]))
        ).data.order
        expect(restricted.shipping_methods[0].name).toEqual(
          full.shipping_methods[0].name
        )
        expect(restricted.shipping_methods[0].shipping_option).toBeUndefined()
      })

      it("removes payment sessions requested through malformed field paths", async () => {
        const restrictedHeaders = await loginWithPolicies([
          "payment:read",
          "payment_collection:read",
        ])
        const getPayment = async (fields: string, headers) =>
          (
            await api.get(
              `/admin/payments?fields=${encodeURIComponent(fields)}`,
              headers
            )
          ).data.payments[0]

        const full = await getPayment(
          "id,*payment_collection.payment_sessions",
          adminHeaders
        )
        expect(full.payment_collection.payment_sessions).toHaveLength(1)

        for (const field of [
          "payment_collection.payment_sessions:.id",
          "*payment_collection.payment_sessions:",
          "*.payment_collection.payment_sessions",
          ".payment_collection.payment_sessions.id",
        ]) {
          const restricted = await getPayment(
            `id,*payment_collection,${field}`,
            restrictedHeaders
          )
          expect(restricted.payment_collection.id).toEqual(
            full.payment_collection.id
          )
          expect(restricted.payment_collection.payment_sessions).toBeUndefined()
        }
      })

      it("removes payment account holders from customers", async () => {
        const container = getContainer()
        const customer = (
          await api.post(
            `/admin/customers`,
            { email: "shopper@medusa.js" },
            adminHeaders
          )
        ).data.customer
        const accountHolder = await container
          .resolve(Modules.PAYMENT)
          .createAccountHolder({
            provider_id: "pp_account-holder_test",
            context: { customer: { id: customer.id, email: customer.email } },
          })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.CUSTOMER]: { customer_id: customer.id },
          [Modules.PAYMENT]: { account_holder_id: accountHolder.id },
        })
        const url = `/admin/customers/${customer.id}?fields=id,account_holders.*,account_holder_link.account_holder.*`

        const full = (await api.get(url, adminHeaders)).data.customer
        expect(full.account_holders[0].external_id).toEqual(
          accountHolder.external_id
        )

        const restricted = (
          await api.get(url, await loginWithPolicies(["customer:read"]))
        ).data.customer
        expect(restricted.id).toEqual(customer.id)
        expect(restricted.account_holders).toBeUndefined()
        expect(
          restricted.account_holder_link?.[0]?.account_holder
        ).toBeUndefined()
      })
    })
  },
})
