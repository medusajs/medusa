import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(60000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let order
    let adminUser

    beforeAll(async () => {
      const container = getContainer()
      ;({ user: adminUser } = await createAdminUser(
        dbConnection,
        adminHeaders,
        container
      ))
      const result = await createOrderSeeder({ api, container })
      order = result.order

      await dbUtils.snapshot()
    })

    describe("POST /admin/payment-collections/:id/mark-as-paid", () => {
      const createCollection = async () => {
        return (
          await api.post(
            "/admin/payment-collections",
            { order_id: order.id, amount: 100 },
            adminHeaders
          )
        ).data.payment_collection
      }

      const getCollectionPayments = async (collectionId) => {
        const { data } = await api.get(
          `/admin/orders/${order.id}?fields=id,*payment_collections.payments`,
          adminHeaders
        )
        return data.order.payment_collections.find(
          (pc) => pc.id === collectionId
        ).payments
      }

      it("records the captured payment under the system provider by default", async () => {
        const collection = await createCollection()

        const { data } = await api.post(
          `/admin/payment-collections/${collection.id}/mark-as-paid`,
          { order_id: order.id },
          adminHeaders
        )

        expect(data.payment_collection).toEqual(
          expect.objectContaining({ status: "completed" })
        )

        const payments = await getCollectionPayments(collection.id)
        expect(payments).toEqual([
          expect.objectContaining({
            provider_id: "pp_system_default",
            amount: 100,
          }),
        ])
        expect(payments[0].captured_at).toBeTruthy()
      })

      it("records the captured payment under the provider passed in provider_id", async () => {
        const collection = await createCollection()

        const { data } = await api.post(
          `/admin/payment-collections/${collection.id}/mark-as-paid`,
          { order_id: order.id, provider_id: "pp_system_default_2" },
          adminHeaders
        )

        expect(data.payment_collection).toEqual(
          expect.objectContaining({ status: "completed" })
        )

        const payments = await getCollectionPayments(collection.id)
        expect(payments).toEqual([
          expect.objectContaining({
            provider_id: "pp_system_default_2",
            amount: 100,
          }),
        ])
        expect(payments[0].captured_at).toBeTruthy()
      })

      it("records the acting admin user on the capture", async () => {
        const collection = await createCollection()

        await api.post(
          `/admin/payment-collections/${collection.id}/mark-as-paid`,
          { order_id: order.id },
          adminHeaders
        )

        const payments = await getCollectionPayments(collection.id)
        const { data } = await api.get(
          `/admin/payments/${payments[0].id}?fields=id,*captures`,
          adminHeaders
        )

        expect(data.payment.captures).toEqual([
          expect.objectContaining({ created_by: adminUser.id }),
        ])
      })

      it("rejects replacing the payment session while the collection is being marked as paid", async () => {
        const container = getContainer()
        const publishableKey = await generatePublishableKey(container)
        const storeHeaders = generateStoreHeaders({ publishableKey })
        const collection = await createCollection()

        const paymentModule = container.resolve(Modules.PAYMENT)
        const authorizePaymentSession =
          paymentModule.authorizePaymentSession.bind(paymentModule)
        let replacement

        const authorizeSpy = jest
          .spyOn(paymentModule, "authorizePaymentSession")
          .mockImplementationOnce(async (...args) => {
            replacement = api
              .post(
                `/store/payment-collections/${collection.id}/payment-sessions`,
                { provider_id: "pp_system_default" },
                storeHeaders
              )
              .catch((e) => e)
            await new Promise((resolve) => setTimeout(resolve, 1000))
            return await authorizePaymentSession(...args)
          })

        const response = await api
          .post(
            `/admin/payment-collections/${collection.id}/mark-as-paid`,
            { order_id: order.id },
            adminHeaders
          )
          .catch((e) => e.response)
        const error = await replacement
        authorizeSpy.mockRestore()

        expect(response.status).toEqual(200)
        expect(response.data.payment_collection.status).toEqual("completed")
        expect(error.response?.status).toEqual(400)
      })
    })
  },
})
