import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/utils"
import { refreshPaymentCollectionForCartWorkflow } from "@medusajs/core-flows"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { getProductFixture } from "../../../../helpers/fixtures"

jest.setTimeout(60000)

const providerId = "pp_system_default"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api }) => {
    let storeHeaders
    let region
    let salesChannel
    let product

    const createCartWithSubMinorUnitTotal = async () => {
      // 3 x 3.333 = 9.999, a total that has more decimals than EUR allows
      const cart = (
        await api.post(
          "/store/carts",
          {
            region_id: region.id,
            sales_channel_id: salesChannel.id,
            items: [{ variant_id: product.variants[0].id, quantity: 3 }],
          },
          storeHeaders
        )
      ).data.cart

      expect(cart.total).toEqual(9.999)

      return cart
    }

    beforeEach(async () => {
      const container = getContainer()
      const publishableKey = await generatePublishableKey(container)
      storeHeaders = generateStoreHeaders({ publishableKey })
      await createAdminUser(dbConnection, adminHeaders, container)

      region = (
        await api.post(
          "/admin/regions",
          {
            name: "Test Region",
            currency_code: "eur",
            countries: ["de"],
            payment_providers: [providerId],
          },
          adminHeaders
        )
      ).data.region

      salesChannel = (
        await api.post("/admin/sales-channels", { name: "Web" }, adminHeaders)
      ).data.sales_channel

      const shippingProfile = (
        await api.post(
          "/admin/shipping-profiles",
          { name: "Test", type: "default" },
          adminHeaders
        )
      ).data.shipping_profile

      product = (
        await api.post(
          "/admin/products",
          getProductFixture({
            title: "test",
            status: "published",
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                manage_inventory: false,
                prices: [{ amount: 3.333, currency_code: "eur" }],
              },
            ],
          }),
          adminHeaders
        )
      ).data.product
    })

    describe("payment collection amount for a cart with a sub-minor-unit total", () => {
      it("rounds the amount to the currency's minor unit", async () => {
        const cart = await createCartWithSubMinorUnitTotal()

        const paymentCollection = (
          await api.post(
            "/store/payment-collections",
            { cart_id: cart.id },
            storeHeaders
          )
        ).data.payment_collection

        expect(paymentCollection.amount).toEqual(10)
      })

      it("keeps the payment sessions when the cart total does not change", async () => {
        const cart = await createCartWithSubMinorUnitTotal()

        const paymentCollection = (
          await api.post(
            "/store/payment-collections",
            { cart_id: cart.id },
            storeHeaders
          )
        ).data.payment_collection

        const session = (
          await api.post(
            `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
            { provider_id: providerId },
            storeHeaders
          )
        ).data.payment_collection.payment_sessions[0]

        await refreshPaymentCollectionForCartWorkflow(getContainer()).run({
          input: { cart_id: cart.id },
        })

        const sessions = await getContainer()
          .resolve(Modules.PAYMENT)
          .listPaymentSessions({ payment_collection_id: paymentCollection.id })

        expect(sessions).toEqual([expect.objectContaining({ id: session.id })])
      })
    })
  },
})
