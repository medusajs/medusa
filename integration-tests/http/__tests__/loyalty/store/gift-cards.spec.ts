import { voidOrderGiftCardsWorkflow } from "@medusajs/loyalty-plugin/workflows"
import { ProductStatus } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { createAuthenticatedCustomer } from "../../../../modules/helpers/create-authenticated-customer"

jest.setTimeout(60 * 1000)

const giftCardPayload = {
  currency_code: "usd",
  value: 1000,
  code: "TEST1",
  line_item_id: "lin_123",
}

const waitFor = async <T>(
  retrieve: () => Promise<T>,
  isReady: (value: T) => boolean
) => {
  let value = await retrieve()

  for (let attempt = 0; attempt < 20 && !isReady(value); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    value = await retrieve()
  }

  return value
}

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer, dbUtils }) => {
    let customer
    let storeHeaders

    beforeAll(async () => {
      await createAdminUser(dbConnection, adminHeaders, getContainer())
      const publishableKey = await generatePublishableKey(getContainer())
      storeHeaders = generateStoreHeaders({ publishableKey })

      const user = await createAuthenticatedCustomer(api, storeHeaders, {
        email: "initial@customer.com",
      })

      storeHeaders.headers["Authorization"] = `Bearer ${user.jwt}`
      customer = user.customer

      await dbUtils.snapshot()
    })

    describe("GET /store/gift-cards/:code", () => {
      it("should retrieve a gift card by code", async () => {
        const created = (
          await api.post(`/admin/gift-cards`, giftCardPayload, adminHeaders)
        ).data.gift_card

        const {
          data: { gift_card },
        } = await api.get(`/store/gift-cards/${created.code}`, storeHeaders)

        expect(gift_card).toEqual(
          expect.objectContaining({
            id: created.id,
            code: "TEST1",
            currency_code: "usd",
            value: 1000,
          })
        )
      })

      it("should not expose the gift card's purchase reference", async () => {
        const created = (
          await api.post(
            `/admin/gift-cards`,
            {
              ...giftCardPayload,
              reference: "order",
              reference_id: "order_123",
            },
            adminHeaders
          )
        ).data.gift_card

        const {
          data: { gift_card },
        } = await api.get(
          `/store/gift-cards/${created.code}?fields=+reference,+reference_id`,
          storeHeaders
        )

        expect(gift_card.id).toEqual(created.id)
        expect(gift_card).not.toHaveProperty("reference")
        expect(gift_card).not.toHaveProperty("reference_id")
      })

      it("should return not found for an invalid code", async () => {
        const { response } = await api
          .get(`/store/gift-cards/INVALID-CODE`, storeHeaders)
          .catch((e) => e)

        expect(response.status).toBe(404)
        expect(response.data.message).toBe("Gift card not found")
      })
    })

    describe("gift cards purchased in an order", () => {
      let region
      let salesChannel
      let order
      let giftCards

      const createProduct = async (data) =>
        (
          await api.post(
            `/admin/products`,
            {
              status: ProductStatus.PUBLISHED,
              options: [{ title: "Value", values: ["default"] }],
              ...data,
              variants: [
                {
                  title: "default",
                  manage_inventory: false,
                  options: { Value: "default" },
                  prices: data.prices,
                },
              ],
              prices: undefined,
            },
            adminHeaders
          )
        ).data.product

      const createCart = async (variantId: string, quantity: number) =>
        (
          await api.post(
            `/store/carts`,
            {
              email: "buyer@test.com",
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              items: [{ variant_id: variantId, quantity }],
            },
            storeHeaders
          )
        ).data.cart

      const completeCart = async (cartId: string) =>
        (await api.post(`/store/carts/${cartId}/complete`, {}, storeHeaders))
          .data.order

      const getBalances = async () =>
        await Promise.all(
          giftCards.map(
            async ({ code }) =>
              (
                await api.get(
                  `/store/gift-cards/${code}?fields=store_credit_account.balance`,
                  storeHeaders
                )
              ).data.gift_card.store_credit_account.balance
          )
        )

      const claimGiftCard = async (id: string) => {
        const { data } = await api.get(
          `/admin/gift-cards/${id}?fields=store_credit_account.code`,
          adminHeaders
        )

        await api.post(
          `/store/store-credit-accounts/claim`,
          { code: data.gift_card.store_credit_account.code },
          storeHeaders
        )
      }

      const getCustomerAccounts = async () =>
        (
          await api.get(
            `/admin/store-credit-accounts?customer_id=${customer.id}`,
            adminHeaders
          )
        ).data.store_credit_accounts

      const getCustomerBalance = async () =>
        (await getCustomerAccounts())[0].balance

      const spendGiftCard = async (code: string) => {
        const product = await createProduct({
          title: "Shirt",
          prices: [{ amount: 20, currency_code: "usd" }],
        })
        const cart = await createCart(product.variants[0].id, 1)

        await api.post(
          `/store/carts/${cart.id}/gift-cards`,
          { code },
          storeHeaders
        )

        return await completeCart(cart.id)
      }

      beforeEach(async () => {
        salesChannel = (
          await api.post(
            `/admin/sales-channels`,
            { name: "Webshop" },
            adminHeaders
          )
        ).data.sales_channel

        region = (
          await api.post(
            `/admin/regions`,
            {
              name: "US",
              currency_code: "usd",
              payment_providers: ["pp_system_default"],
            },
            adminHeaders
          )
        ).data.region

        const product = await createProduct({
          title: "Gift card",
          is_giftcard: true,
          prices: [{ amount: 50, currency_code: "usd" }],
        })
        const cart = await createCart(product.variants[0].id, 2)

        const paymentCollection = (
          await api.post(
            `/store/payment-collections`,
            { cart_id: cart.id },
            storeHeaders
          )
        ).data.payment_collection

        await api.post(
          `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
          { provider_id: "pp_system_default" },
          storeHeaders
        )

        const { id } = await completeCart(cart.id)

        order = (
          await api.get(
            `/admin/orders/${id}?fields=*payment_collections.payments`,
            adminHeaders
          )
        ).data.order

        await api.post(
          `/admin/payments/${order.payment_collections[0].payments[0].id}/capture`,
          {},
          adminHeaders
        )

        giftCards = await waitFor(
          async () =>
            (
              await api.get(
                `/admin/gift-cards?reference_id=${order.id}`,
                adminHeaders
              )
            ).data.gift_cards,
          (cards) =>
            cards.length === 2 &&
            cards.every((card) => card.status === "redeemed")
        )

        expect(await getBalances()).toEqual([50, 50])
      })

      it("should void the gift cards when the order is canceled", async () => {
        await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)

        const balances = await waitFor(getBalances, (values) =>
          values.every((value) => value === 0)
        )

        expect(balances).toEqual([0, 0])

        const { response } = await spendGiftCard(giftCards[0].code).catch(
          (e) => e
        )

        expect(response.status).toEqual(400)
      })

      it("should void only the remaining balance of a partially spent gift card", async () => {
        const spendingOrder = await spendGiftCard(giftCards[0].code)

        expect(spendingOrder.total).toEqual(0)
        expect(await getBalances()).toEqual([30, 50])

        await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)

        const balances = await waitFor(getBalances, (values) =>
          values.every((value) => value === 0)
        )

        expect(balances).toEqual([0, 0])
      })

      it("should recover a claimed gift card from the customer's store credit", async () => {
        await claimGiftCard(giftCards[0].id)

        expect(await getBalances()).toEqual([0, 50])
        expect(await getCustomerBalance()).toEqual(50)

        await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)

        const balance = await waitFor(
          getCustomerBalance,
          (value) => value === 0
        )

        expect(balance).toEqual(0)
        expect(await getBalances()).toEqual([0, 0])
      })

      it("should recover at most the claimed amount, once", async () => {
        await claimGiftCard(giftCards[0].id)
        await claimGiftCard(giftCards[1].id)

        const [account] = await getCustomerAccounts()

        await api.post(
          `/admin/store-credit-accounts/${account.id}/credit`,
          { amount: 15 },
          adminHeaders
        )

        expect(await getCustomerBalance()).toEqual(115)

        await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)
        await waitFor(getCustomerBalance, (value) => value === 15)

        await voidOrderGiftCardsWorkflow(getContainer()).run({
          input: { order_id: order.id },
        })

        expect(await getCustomerBalance()).toEqual(15)
      })

      it("should void all gift cards when one is spent during the cancelation", async () => {
        const { data } = await api.get(
          `/admin/gift-cards/${giftCards[0].id}?fields=store_credit_account.id`,
          adminHeaders
        )
        const accountId = data.gift_card.store_credit_account.id
        const trx = await dbConnection.transaction()

        try {
          await trx("store_credit_account")
            .select("id")
            .where("id", accountId)
            .forUpdate()

          await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)
          await new Promise((resolve) => setTimeout(resolve, 1500))

          await trx("store_credit_account_transaction").insert({
            id: "sc_trx_concurrent",
            account_id: accountId,
            amount: 20,
            raw_amount: JSON.stringify({ value: "20", precision: 20 }),
            type: "debit",
            reference: "cart",
            reference_id: "cart_123",
          })
          await trx.commit()
        } catch (e) {
          await trx.rollback()
          throw e
        }

        const balances = await waitFor(getBalances, (values) =>
          values.every((value) => value === 0)
        )

        expect(balances).toEqual([0, 0])
      })

      it("should recover a gift card that is being claimed during the cancelation", async () => {
        await claimGiftCard(giftCards[1].id)

        const [account] = await getCustomerAccounts()
        const trx = await dbConnection.transaction()
        let claim

        try {
          await trx("store_credit_account")
            .select("id")
            .where("id", account.id)
            .forUpdate()

          claim = claimGiftCard(giftCards[0].id)
          await new Promise((resolve) => setTimeout(resolve, 1500))

          expect(await getBalances()).toEqual([50, 0])

          await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)
          await new Promise((resolve) => setTimeout(resolve, 1500))
        } finally {
          await trx.rollback()
          await claim
        }

        const balance = await waitFor(
          getCustomerBalance,
          (value) => value === 0
        )

        expect(balance).toEqual(0)
        expect(await getBalances()).toEqual([0, 0])
      })

      it("should not void gift cards that weren't purchased in the canceled order", async () => {
        const otherGiftCard = (
          await api.post(
            `/admin/gift-cards`,
            {
              currency_code: "usd",
              value: 10,
              code: "GOODWILL",
              reference: "order",
              reference_id: order.id,
              line_item_id: "lin_123",
            },
            adminHeaders
          )
        ).data.gift_card

        await api.post(`/admin/orders/${order.id}/cancel`, {}, adminHeaders)

        await waitFor(getBalances, (values) =>
          values.every((value) => value === 0)
        )

        giftCards = [...giftCards, otherGiftCard]

        expect(await getBalances()).toEqual([0, 0, 10])
      })
    })
  },
})
