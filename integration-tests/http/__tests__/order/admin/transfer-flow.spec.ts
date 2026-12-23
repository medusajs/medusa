import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(300000)

const adminTemplateName = "transfer-flow-admin-template"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let user

    const getTransferToken = async (orderId: string) => {
      const [action] = await getContainer()
        .resolve(Modules.ORDER)
        .listOrderChangeActions(
          { order_id: orderId, action: "TRANSFER_CUSTOMER" },
          { order: { created_at: "DESC" }, take: 1 }
        )

      return action.details!.token as string
    }

    beforeAll(async () => {
      user = (await createAdminUser(dbConnection, adminHeaders, getContainer()))
        .user

      await dbUtils.snapshot({ templateName: adminTemplateName })
    })

    describe("Transfer Order flow (Admin)", () => {
      let order
      let customer
      let storeHeaders

      beforeAll(async () => {
        const container = getContainer()

        const publishableKey = await generatePublishableKey(container)
        storeHeaders = generateStoreHeaders({ publishableKey })

        const seeders = await createOrderSeeder({ api, container })

        const registeredCustomerToken = (
          await api.post("/auth/customer/emailpass/register", {
            email: "test@email.com",
            password: "password",
          })
        ).data.token

        customer = (
          await api.post(
            "/store/customers",
            {
              email: "test@email.com",
            },
            {
              headers: {
                Authorization: `Bearer ${registeredCustomerToken}`,
                ...storeHeaders.headers,
              },
            }
          )
        ).data.customer

        order = seeders.order

        await dbUtils.snapshot()
      })

      it("should pass order transfer flow from admin successfully", async () => {
        // 1. Admin requests order transfer for a customer with an account
        await api.post(
          `/admin/orders/${order.id}/transfer`,
          {
            customer_id: customer.id,
            update_order_email: true,
          },
          adminHeaders
        )

        const orderResult = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id,+email`,
            adminHeaders
          )
        ).data.order

        // 2. Order still belongs to the guest customer since the transfer hasn't been accepted yet
        expect(orderResult.email).toEqual("tony@stark-industries.com")
        expect(orderResult.customer_id).not.toEqual(customer.id)

        const orderPreviewResult = (
          await api.get(`/admin/orders/${order.id}/preview`, adminHeaders)
        ).data.order

        expect(orderPreviewResult).toEqual(
          expect.objectContaining({
            customer_id: customer.id,
            order_change: expect.objectContaining({
              change_type: "transfer",
              status: "requested",
              requested_by: user.id,
            }),
          })
        )

        const orderChangesResult = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChangesResult.length).toEqual(1)
        expect(orderChangesResult[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: user.id,
            created_by: user.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                  new_email: "test@email.com",
                }),
              }),
            ]),
          })
        )

        expect(orderChangesResult[0].actions[0].details).not.toHaveProperty(
          "token"
        )
        expect(orderPreviewResult.actions[0].details).not.toHaveProperty(
          "token"
        )

        const detailsOnlyChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=id,actions.details`,
            adminHeaders
          )
        ).data.order_changes

        expect(detailsOnlyChanges[0].actions[0]).not.toHaveProperty("action")
        expect(detailsOnlyChanges[0].actions[0].details).not.toHaveProperty(
          "token"
        )

        // 3. Guest customer who received the token accepts the transfer
        await api.post(
          `/store/orders/${order.id}/transfer/accept`,
          { token: await getTransferToken(order.id) },
          {
            headers: {
              ...storeHeaders.headers,
            },
          }
        )

        const finalOrderResult = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id,+email`,
            adminHeaders
          )
        ).data.order

        // 4. Customer account is now associated with the order and email is updated to the customer's email
        expect(finalOrderResult.email).toEqual("test@email.com")
        expect(finalOrderResult.customer_id).toEqual(customer.id)
      })

      it("should cancel an order transfer request from admin successfully", async () => {
        await api.post(
          `/admin/orders/${order.id}/transfer`,
          {
            customer_id: customer.id,
          },
          adminHeaders
        )

        await api.get(
          `/admin/orders/${order.id}?fields=+customer_id,+email`,
          adminHeaders
        )

        let orderPreviewResult = (
          await api.get(`/admin/orders/${order.id}/preview`, adminHeaders)
        ).data.order

        expect(orderPreviewResult).toEqual(
          expect.objectContaining({
            customer_id: customer.id,
            order_change: expect.objectContaining({
              change_type: "transfer",
              status: "requested",
              requested_by: user.id,
            }),
          })
        )

        await api.post(
          `/admin/orders/${order.id}/transfer/cancel`,
          {},
          adminHeaders
        )

        orderPreviewResult = (
          await api.get(`/admin/orders/${order.id}/preview`, adminHeaders)
        ).data.order

        expect(orderPreviewResult.order_change).not.toBeDefined()

        const orderChangesResult = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChangesResult.length).toEqual(0)
      })

      it("should not treat a pending order transfer as an order edit", async () => {
        await api.post(
          `/admin/orders/${order.id}/transfer`,
          { customer_id: customer.id },
          adminHeaders
        )

        const itemsError = await api
          .post(
            `/admin/order-edits/${order.id}/items`,
            { items: [] },
            adminHeaders
          )
          .catch((e) => e)

        expect(itemsError.response.status).toEqual(400)
        expect(itemsError.response.data.message).toEqual(
          "An active Order Change is required to proceed"
        )

        const confirmError = await api
          .post(`/admin/order-edits/${order.id}/confirm`, {}, adminHeaders)
          .catch((e) => e)

        expect(confirmError.response.status).toEqual(400)

        const orderResult = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id`,
            adminHeaders
          )
        ).data.order

        expect(orderResult.customer_id).not.toEqual(customer.id)

        const orderChanges = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChanges).toEqual([
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
          }),
        ])
      })

      it("should fail to request order transfer to a guest customer", async () => {
        const customer = (
          await api.post(
            "/admin/customers",
            {
              first_name: "guest",
              email: "guest@medusajs.com",
            },
            adminHeaders
          )
        ).data.customer

        const err = await api
          .post(
            `/admin/orders/${order.id}/transfer`,
            {
              customer_id: customer.id,
            },
            adminHeaders
          )
          .catch((e: any) => e)

        expect(err.response.status).toBe(400)
        expect(err.response.data).toEqual(
          expect.objectContaining({
            type: "invalid_data",
            message: `Cannot transfer order: ${order.id} to a guest customer account: guest@medusajs.com`,
          })
        )
      })

      it("should fail to accept order transfer with invalid token", async () => {
        await api.post(
          `/admin/orders/${order.id}/transfer`,
          {
            customer_id: customer.id,
          },
          adminHeaders
        )

        const orderChangesResult = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChangesResult.length).toEqual(1)
        expect(orderChangesResult[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: user.id,
            created_by: user.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                }),
              }),
            ]),
          })
        )

        const err = await api
          .post(
            `/store/orders/${order.id}/transfer/accept`,
            { token: "fake-token" },
            {
              headers: {
                ...storeHeaders.headers,
              },
            }
          )
          .catch((e: any) => e)

        expect(err.response.status).toBe(400)
        expect(err.response.data).toEqual(
          expect.objectContaining({
            type: "not_allowed",
            message: `Invalid token.`,
          })
        )
      })
    })

    describe("Transfer Order flow (Store, self-serve)", () => {
      let order
      let customer
      let storeHeaders
      let signInToken

      beforeAll(async () => {
        await dbUtils.restore({ templateName: adminTemplateName })

        const container = getContainer()

        const publishableKey = await generatePublishableKey(container)
        storeHeaders = generateStoreHeaders({ publishableKey })

        const seeders = await createOrderSeeder({ api, container })

        const registeredCustomerToken = (
          await api.post("/auth/customer/emailpass/register", {
            email: "test@email.com",
            password: "password",
          })
        ).data.token

        customer = (
          await api.post(
            "/store/customers",
            {
              email: "test@email.com",
            },
            {
              headers: {
                Authorization: `Bearer ${registeredCustomerToken}`,
                ...storeHeaders.headers,
              },
            }
          )
        ).data.customer

        signInToken = (
          await api.post("/auth/customer/emailpass", {
            email: "test@email.com",
            password: "password",
          })
        ).data.token

        order = seeders.order

        await dbUtils.snapshot()
      })

      it("should pass order transfer flow from storefront successfully", async () => {
        // 1. Customer requests order transfer
        const storeOrder = (
          await api.post(
            `/store/orders/${order.id}/transfer/request?fields=+email,+customer_id`,
            {},
            {
              headers: {
                authorization: `Bearer ${signInToken}`,
                ...storeHeaders.headers,
              },
            }
          )
        ).data.order

        // 2. Order still belongs to the guest customer since the transfer hasn't been accepted yet
        expect(storeOrder.email).toEqual("tony@stark-industries.com")
        expect(storeOrder.customer_id).not.toEqual(customer.id)

        const orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: customer.id,
            created_by: customer.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: {
                  original_email: "tony@stark-industries.com",
                },
              }),
            ]),
          })
        )

        // 3. Guest customer who received the token accepts the transfer
        const finalOrder = (
          await api.post(
            `/store/orders/${order.id}/transfer/accept?fields=+email,+customer_id`,
            { token: await getTransferToken(order.id) },
            storeHeaders
          )
        ).data.order

        // 4. Customer account is now associated with the order and email is still the original email, since update_order_email is not true on the request
        expect(finalOrder.email).toEqual("tony@stark-industries.com")
        expect(finalOrder.customer_id).toEqual(customer.id)
      })

      it("should cancel a customer transfer request as an admin", async () => {
        await api.post(
          `/store/orders/${order.id}/transfer/request`,
          {},
          {
            headers: {
              authorization: `Bearer ${signInToken}`,
              ...storeHeaders.headers,
            },
          }
        )

        let orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: customer.id,
            created_by: customer.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                }),
              }),
            ]),
          })
        )

        // Admin cancels the transfer request
        await api.post(
          `/admin/orders/${order.id}/transfer/cancel`,
          {},
          adminHeaders
        )

        orderChanges = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChanges.length).toEqual(0)
      })

      it("customer should be able to cancel their own transfer request", async () => {
        await api.post(
          `/store/orders/${order.id}/transfer/request`,
          {},
          {
            headers: {
              authorization: `Bearer ${signInToken}`,
              ...storeHeaders.headers,
            },
          }
        )

        let orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: customer.id,
            created_by: customer.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                }),
              }),
            ]),
          })
        )

        await api.post(
          `/store/orders/${order.id}/transfer/cancel`,
          {},
          {
            headers: {
              authorization: `Bearer ${signInToken}`,
              ...storeHeaders.headers,
            },
          }
        )

        orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(0)
      })

      it("original customer should be able to decline a transfer request", async () => {
        await api.post(
          `/store/orders/${order.id}/transfer/request`,
          {},
          {
            headers: {
              authorization: `Bearer ${signInToken}`,
              ...storeHeaders.headers,
            },
          }
        )

        let orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: customer.id,
            created_by: customer.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                }),
              }),
            ]),
          })
        )

        await api.post(
          `/store/orders/${order.id}/transfer/decline`,
          { token: await getTransferToken(order.id) },
          {
            headers: {
              ...storeHeaders.headers,
            },
          }
        )

        orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=+declined_at`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "declined",
            requested_by: customer.id,
            created_by: customer.id,
            declined_at: expect.any(String),
          })
        )
      })

      it("shound not decline a transfer request without proper token", async () => {
        await api.post(
          `/store/orders/${order.id}/transfer/request`,
          {},
          {
            headers: {
              authorization: `Bearer ${signInToken}`,
              ...storeHeaders.headers,
            },
          }
        )

        let orderChanges = (
          await api.get(
            `/admin/orders/${order.id}/changes?fields=*actions`,
            adminHeaders
          )
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            requested_by: customer.id,
            created_by: customer.id,
            confirmed_by: null,
            confirmed_at: null,
            declined_by: null,
            actions: expect.arrayContaining([
              expect.objectContaining({
                version: 2,
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: customer.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                }),
              }),
            ]),
          })
        )

        const error = await api
          .post(
            `/store/orders/${order.id}/transfer/decline`,
            { token: "fake-token" },
            {
              headers: {
                ...storeHeaders.headers,
              },
            }
          )
          .catch((e: any) => e)

        expect(error.response.status).toBe(400)
        expect(error.response.data).toEqual(
          expect.objectContaining({
            type: "not_allowed",
            message: "Invalid token.",
          })
        )

        orderChanges = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChanges.length).toEqual(1)
        expect(orderChanges[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "requested",
            declined_at: null,
          })
        )
      })

      describe("when the order belongs to another registered customer", () => {
        let owner

        beforeEach(async () => {
          const container = getContainer()

          owner = await container
            .resolve(Modules.CUSTOMER)
            .createCustomers({ email: "owner@email.com", has_account: true })

          await container
            .resolve(Modules.ORDER)
            .updateOrders(order.id, { customer_id: owner.id })
        })

        it("should not allow a customer to request the order's transfer", async () => {
          const error = await api
            .post(
              `/store/orders/${order.id}/transfer/request`,
              {},
              {
                headers: {
                  authorization: `Bearer ${signInToken}`,
                  ...storeHeaders.headers,
                },
              }
            )
            .catch((e: any) => e)

          expect(error.response.status).toBe(400)
          expect(error.response.data).toEqual(
            expect.objectContaining({
              type: "not_allowed",
              message: `Order: ${order.id} belongs to a registered customer and can't be transferred by another customer`,
            })
          )

          const orderChanges = (
            await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
          ).data.order_changes

          expect(orderChanges).toHaveLength(0)
        })

        it("should allow an admin to request the order's transfer", async () => {
          await api.post(
            `/admin/orders/${order.id}/transfer`,
            { customer_id: customer.id },
            adminHeaders
          )

          const orderChanges = (
            await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
          ).data.order_changes

          expect(orderChanges).toEqual([
            expect.objectContaining({
              change_type: "transfer",
              status: "requested",
            }),
          ])
        })
      })

      describe("when the order is a draft order", () => {
        beforeEach(async () => {
          await getContainer()
            .resolve(Modules.ORDER)
            .updateOrders(order.id, { is_draft_order: true })
        })

        it("should not allow a customer to request the draft order's transfer or read it", async () => {
          const error = await api
            .post(
              `/store/orders/${order.id}/transfer/request`,
              {},
              {
                headers: {
                  authorization: `Bearer ${signInToken}`,
                  ...storeHeaders.headers,
                },
              }
            )
            .catch((e: any) => e)

          expect(error.response?.status).toBe(404)
          expect(error.response?.data?.order).toBeUndefined()

          const orderChanges = (
            await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
          ).data.order_changes

          expect(orderChanges).toHaveLength(0)
        })
      })
    })

    describe("Transfer Order to Guest flow (Admin)", () => {
      let container: ReturnType<typeof getContainer>

      beforeEach(async () => {
        await dbUtils.restore({ templateName: adminTemplateName })
        container = getContainer()
      })

      it("should transfer an order to a new guest customer, creating it and updating the order email immediately", async () => {
        const { order } = await createOrderSeeder({ api, container })
        const email = "new-guest@medusajs.com"

        await api.post(
          `/admin/orders/${order.id}/transfer/guest`,
          { email },
          adminHeaders
        )

        // A guest customer is created for the email
        const [guest] = (
          await api.get(`/admin/customers?email=${email}`, adminHeaders)
        ).data.customers

        expect(guest).toEqual(
          expect.objectContaining({ email, has_account: false })
        )

        const orderResult = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id,+email`,
            adminHeaders
          )
        ).data.order

        // Applied immediately (no accept step): order now belongs to the new
        // guest and the email is updated to the guest's email
        expect(orderResult.email).toEqual(email)
        expect(orderResult.customer_id).toEqual(guest.id)
        expect(orderResult.customer_id).not.toEqual(order.customer_id)

        const orderChangesResult = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChangesResult.length).toEqual(1)
        expect(orderChangesResult[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "confirmed",
            created_by: user.id,
            confirmed_by: user.id,
            actions: expect.arrayContaining([
              expect.objectContaining({
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: guest.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                  new_email: email,
                }),
              }),
            ]),
          })
        )
      })

      it("should transfer an order to an existing guest customer", async () => {
        const { order } = await createOrderSeeder({ api, container })

        const existingGuest = (
          await api.post(
            "/admin/customers",
            { first_name: "guest", email: "existing-guest@medusajs.com" },
            adminHeaders
          )
        ).data.customer

        expect(existingGuest.has_account).toBe(false)

        await api.post(
          `/admin/orders/${order.id}/transfer/guest`,
          { email: existingGuest.email },
          adminHeaders
        )

        const orderResult = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id,+email`,
            adminHeaders
          )
        ).data.order

        expect(orderResult.customer_id).toEqual(existingGuest.id)
        expect(orderResult.email).toEqual(existingGuest.email)

        const orderChangesResult = (
          await api.get(`/admin/orders/${order.id}/changes`, adminHeaders)
        ).data.order_changes

        expect(orderChangesResult.length).toEqual(1)
        expect(orderChangesResult[0]).toEqual(
          expect.objectContaining({
            change_type: "transfer",
            status: "confirmed",
            created_by: user.id,
            confirmed_by: user.id,
            actions: expect.arrayContaining([
              expect.objectContaining({
                action: "TRANSFER_CUSTOMER",
                reference: "customer",
                reference_id: existingGuest.id,
                details: expect.objectContaining({
                  original_email: "tony@stark-industries.com",
                  new_email: existingGuest.email,
                }),
              }),
            ]),
          })
        )
      })

      it("should fail to transfer an order to a registered customer", async () => {
        const { order } = await createOrderSeeder({ api, container })

        const registeredCustomerToken = (
          await api.post("/auth/customer/emailpass/register", {
            email: "registered@email.com",
            password: "password",
          })
        ).data.token

        const publishableKey = await generatePublishableKey(container)
        const storeHeaders = generateStoreHeaders({ publishableKey })

        const registeredCustomer = (
          await api.post(
            "/store/customers",
            { email: "registered@email.com" },
            {
              headers: {
                Authorization: `Bearer ${registeredCustomerToken}`,
                ...storeHeaders.headers,
              },
            }
          )
        ).data.customer

        const err = await api
          .post(
            `/admin/orders/${order.id}/transfer/guest`,
            { email: registeredCustomer.email },
            adminHeaders
          )
          .catch((e: any) => e)

        expect(err.response.status).toBe(400)
        expect(err.response.data).toEqual(
          expect.objectContaining({
            type: "invalid_data",
            message: `Cannot transfer order: ${order.id} to registered customer account: ${registeredCustomer.email}. Only guest customers are allowed.`,
          })
        )
      })

      it("should fail to transfer an order to the customer it already belongs to", async () => {
        const { order } = await createOrderSeeder({ api, container })

        const currentOrder = (
          await api.get(
            `/admin/orders/${order.id}?fields=+customer_id,+email`,
            adminHeaders
          )
        ).data.order

        const err = await api
          .post(
            `/admin/orders/${order.id}/transfer/guest`,
            { email: currentOrder.email },
            adminHeaders
          )
          .catch((e: any) => e)

        expect(err.response.status).toBe(400)
        expect(err.response.data).toEqual(
          expect.objectContaining({
            type: "invalid_data",
            message: `Order: ${order.id} already belongs to customer: ${currentOrder.customer_id}`,
          })
        )
      })

      it("should fail to transfer an order with an invalid email", async () => {
        const { order } = await createOrderSeeder({ api, container })

        const err = await api
          .post(
            `/admin/orders/${order.id}/transfer/guest`,
            { email: "not-an-email" },
            adminHeaders
          )
          .catch((e: any) => e)

        expect(err.response.status).toBe(400)
      })
    })
  },
})
