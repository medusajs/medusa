import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  Modules,
  ReturnStatus,
  RuleOperator,
} from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../helpers/create-admin-user"

jest.setTimeout(60000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let order, order2, storeOrder
    let returnShippingOption
    let shippingProfile
    let fulfillmentSet
    let returnReason, returnReasonTwo
    let inventoryItem
    let location
    let storeHeaders

    beforeAll(async () => {
      const container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)

      const publishableKey = await generatePublishableKey(container)
      storeHeaders = generateStoreHeaders({ publishableKey })

      shippingProfile = (
        await api.post(
          `/admin/shipping-profiles`,
          {
            name: "Test",
            type: "default",
          },
          adminHeaders
        )
      ).data.shipping_profile

      const product = (
        await api.post(
          "/admin/products",
          {
            title: "Test product",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                sku: "test-variant",
                options: { size: "l" },
                prices: [
                  {
                    currency_code: "usd",
                    amount: 10,
                  },
                ],
              },
            ],
          },
          adminHeaders
        )
      ).data.product

      returnReason = (
        await api.post(
          "/admin/return-reasons",
          {
            value: "return-reason-test",
            label: "Test return reason",
            description: "This is the reason description!!!",
          },
          adminHeaders
        )
      ).data.return_reason

      returnReasonTwo = (
        await api.post(
          "/admin/return-reasons",
          {
            value: "return-reason-test-two",
            label: "Test return reason two",
            description: "This is the reason description!!!",
          },
          adminHeaders
        )
      ).data.return_reason

      const orderModule = container.resolve(Modules.ORDER)

      order = await orderModule.createOrders({
        region_id: "test_region_id",
        email: "foo@bar.com",
        items: [
          {
            title: "Custom Item 2",
            variant_id: product.variants[0].id,
            quantity: 2,
            unit_price: 25,
          },
        ],
        sales_channel_id: "test",
        shipping_address: {
          first_name: "Test",
          last_name: "Test",
          address_1: "Test",
          city: "Test",
          country_code: "US",
          postal_code: "12345",
          phone: "12345",
        },
        billing_address: {
          first_name: "Test",
          last_name: "Test",
          address_1: "Test",
          city: "Test",
          country_code: "US",
          postal_code: "12345",
        },
        shipping_methods: [
          {
            name: "Test shipping method",
            amount: 10,
            data: {},
            tax_lines: [
              {
                description: "shipping Tax 1",
                tax_rate_id: "tax_usa_shipping",
                code: "code",
                rate: 10,
              },
            ],
          },
        ],
        currency_code: "usd",
        customer_id: "joe",
      })

      order2 = await orderModule.createOrders({
        region_id: "test_region_id",
        email: "foo@bar2.com",
        items: [
          {
            title: "Custom Iasdasd2",
            quantity: 1,
            unit_price: 20,
          },
        ],
        sales_channel_id: "test",
        shipping_address: {
          first_name: "Test",
          last_name: "Test",
          address_1: "Test",
          city: "Test",
          country_code: "US",
          postal_code: "12345",
          phone: "12345",
        },
        billing_address: {
          first_name: "Test",
          last_name: "Test",
          address_1: "Test",
          city: "Test",
          country_code: "US",
          postal_code: "12345",
        },
        currency_code: "usd",
        customer_id: "joe",
        transactions: [
          {
            amount: 20,
            currency_code: "usd",
          },
        ],
      })

      location = (
        await api.post(
          `/admin/stock-locations`,
          {
            name: "Test location",
          },
          adminHeaders
        )
      ).data.stock_location

      location = (
        await api.post(
          `/admin/stock-locations/${location.id}/fulfillment-sets?fields=*fulfillment_sets`,
          {
            name: "Test",
            type: "test-type",
          },
          adminHeaders
        )
      ).data.stock_location

      fulfillmentSet = (
        await api.post(
          `/admin/fulfillment-sets/${location.fulfillment_sets[0].id}/service-zones`,
          {
            name: "Test",
            geo_zones: [{ type: "country", country_code: "us" }],
          },
          adminHeaders
        )
      ).data.fulfillment_set

      inventoryItem = (
        await api.post(
          `/admin/inventory-items`,
          { sku: "inv-1234" },
          adminHeaders
        )
      ).data.inventory_item

      await api.post(
        `/admin/inventory-items/${inventoryItem.id}/location-levels`,
        {
          location_id: location.id,
          stocked_quantity: 2,
        },
        adminHeaders
      )

      await api.post(
        `/admin/stock-locations/${location.id}/fulfillment-providers`,
        { add: ["manual_test-provider"] },
        adminHeaders
      )

      const remoteLink = container.resolve(
        ContainerRegistrationKeys.REMOTE_LINK
      )

      await remoteLink.create([
        {
          [Modules.SALES_CHANNEL]: {
            sales_channel_id: "test",
          },
          [Modules.STOCK_LOCATION]: {
            stock_location_id: location.id,
          },
        },
        {
          [Modules.PRODUCT]: {
            variant_id: product.variants[0].id,
          },
          [Modules.INVENTORY]: {
            inventory_item_id: inventoryItem.id,
          },
        },
      ])

      // create reservation for inventory item that is initially on the order
      const inventoryModule = container.resolve(Modules.INVENTORY)
      await inventoryModule.createReservationItems([
        {
          inventory_item_id: inventoryItem.id,
          location_id: location.id,
          quantity: 2,
          line_item_id: order.items[0].id,
        },
      ])

      const shippingOptionPayload = {
        name: "Return shipping",
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        provider_id: "manual_test-provider",
        price_type: "flat",
        type: {
          label: "Test type",
          description: "Test description",
          code: "test-code",
        },
        prices: [
          {
            currency_code: "usd",
            amount: 1000,
          },
        ],
        rules: [
          {
            operator: RuleOperator.EQ,
            attribute: "is_return",
            value: "true",
          },
        ],
      }

      returnShippingOption = (
        await api.post(
          "/admin/shipping-options",
          shippingOptionPayload,
          adminHeaders
        )
      ).data.shipping_option

      const item = order.items[0]

      await api.post(
        `/admin/orders/${order.id}/fulfillments`,
        {
          items: [
            {
              id: item.id,
              quantity: 2,
            },
          ],
        },
        adminHeaders
      )

      await api.post(
        `/admin/orders/${order2.id}/fulfillments`,
        {
          items: [
            {
              id: order2.items[0].id,
              quantity: 1,
            },
          ],
        },
        adminHeaders
      )

      await dbUtils.snapshot()
    })

    describe("Admin Returns lifecycle", () => {
      it("Full flow with 2 orders", async () => {
        let result = await api.post(
          "/admin/returns",
          {
            order_id: order.id,
            description: "Test",
          },
          adminHeaders
        )

        expect(result.data.return.created_by).toEqual(expect.any(String))

        let r2 = await api.post(
          "/admin/returns",
          {
            order_id: order2.id,
          },
          adminHeaders
        )

        const returnId2 = r2.data.return.id
        const item2 = order2.items[0]

        await api.post(
          `/admin/returns/${returnId2}/request-items`,
          {
            items: [
              {
                id: item2.id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/returns/${returnId2}/shipping-method`,
          {
            shipping_option_id: returnShippingOption.id,
          },
          adminHeaders
        )

        await api.post(`/admin/returns/${returnId2}/request`, {}, adminHeaders)

        const returnId = result.data.return.id

        const item = order.items[0]

        result = await api.post(
          `/admin/returns/${returnId}/request-items`,
          {
            items: [
              {
                id: item.id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/returns/${returnId}/shipping-method`,
          {
            shipping_option_id: returnShippingOption.id,
          },
          adminHeaders
        )

        // updated the requested quantitty
        const updateReturnItemActionId =
          result.data.order_preview.items[0].actions[0].id

        result = await api.post(
          `/admin/returns/${returnId}/request-items/${updateReturnItemActionId}`,
          {
            quantity: 2,
          },
          adminHeaders
        )
        result = await api.post(
          `/admin/returns/${returnId}/request`,
          {},
          adminHeaders
        )

        result = (await api.get(`/admin/returns?fields=*items`, adminHeaders))
          .data.returns
        expect(result).toHaveLength(2)
      })

      // Simple lifecyle:
      // 1. Initiate return
      // 2. Request to return items
      // 3. Add return shipping
      // 4. Confirm return
      it("should initiate a return", async () => {
        let result = await api.post(
          "/admin/returns",
          {
            order_id: order.id,
            description: "Test",
          },
          adminHeaders
        )

        const returnId = result.data.return.id

        expect(result.data.return).toEqual(
          expect.objectContaining({
            id: expect.any(String),
            order_id: order.id,
            status: "open",
          })
        )

        expect(result.data.order.order_change).toEqual(
          expect.objectContaining({
            id: expect.any(String),
            return_id: returnId,
            change_type: "return_request",
            description: "Test",
            status: "pending",
            order_id: order.id,
          })
        )

        result = await api.post(
          `/admin/returns/${returnId}`,
          {
            location_id: location.id,
            metadata: { hello: "world" },
            no_notification: true,
          },
          adminHeaders
        )

        expect(result.data.return).toEqual(
          expect.objectContaining({
            id: returnId,
            location_id: location.id,
            metadata: { hello: "world" },
            no_notification: true,
          })
        )

        const item = order.items[0]

        result = await api.post(
          `/admin/returns/${returnId}/request-items`,
          {
            items: [
              {
                id: item.id,
                quantity: 2,
                reason_id: returnReason.id,
              },
            ],
          },
          adminHeaders
        )

        expect(result.data.order_preview.summary).toEqual(
          expect.objectContaining({
            transaction_total: 0,
            current_order_total: 61,
            pending_difference: 61, // item is not yet received
            paid_total: 0,
            refunded_total: 0,
          })
        )

        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                unit_price: 25,
                quantity: 2,
                subtotal: 50,
                total: 50,
                fulfilled_total: 50,
                return_requested_total: 50,
                detail: expect.objectContaining({
                  quantity: 2,
                  return_requested_quantity: 2,
                }),
              }),
            ]),
          })
        )

        // Remove item return request
        const returnItemActionId =
          result.data.order_preview.items[0].actions[0].id
        result = await api.delete(
          `/admin/returns/${returnId}/request-items/${returnItemActionId}`,
          adminHeaders
        )

        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                detail: expect.objectContaining({
                  return_requested_quantity: 0,
                }),
              }),
            ]),
          })
        )

        // Add item return request again
        result = await api.post(
          `/admin/returns/${returnId}/request-items`,
          {
            items: [
              {
                id: item.id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                detail: expect.objectContaining({
                  return_requested_quantity: 1,
                }),
              }),
            ]),
          })
        )

        // updated the requested quantitty
        const updateReturnItemActionId =
          result.data.order_preview.items[0].actions[0].id

        result = await api.post(
          `/admin/returns/${returnId}/request-items/${updateReturnItemActionId}`,
          {
            quantity: 2,
            internal_note: "Test internal note",
            reason_id: returnReason.id,
          },
          adminHeaders
        )

        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                detail: expect.objectContaining({
                  quantity: 2,
                  return_requested_quantity: 2,
                }),
              }),
            ]),
          })
        )

        result = await api.post(
          `/admin/returns/${returnId}/shipping-method`,
          {
            shipping_option_id: returnShippingOption.id,
          },
          adminHeaders
        )

        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                unit_price: 25,
                quantity: 2,
                subtotal: 50,
                total: 50,
                fulfilled_total: 50,
                return_requested_total: 50,
                actions: expect.arrayContaining([
                  expect.objectContaining({
                    details: expect.objectContaining({
                      quantity: 2,
                    }),
                    internal_note: "Test internal note",
                  }),
                ]),
              }),
            ]),
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                name: "Return shipping",
                amount: 1000,
                subtotal: 1000,
                total: 1000,
              }),
            ]),
          })
        )

        let orderPreview = await api.get(
          `/admin/orders/${order.id}/preview`,
          adminHeaders
        )

        expect(orderPreview.data.order).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                unit_price: 25,
                quantity: 2,
                subtotal: 50,
                total: 50,
                fulfilled_total: 50,
                return_requested_total: 50,
              }),
            ]),
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                name: "Return shipping",
                amount: 1000,
                subtotal: 1000,
                total: 1000,
              }),
            ]),
          })
        )

        expect(result.data.order_preview.shipping_methods).toHaveLength(2)

        // remove shipping method
        const shippingActionId =
          result.data.order_preview.shipping_methods[1].actions[0].id
        result = await api.delete(
          `/admin/returns/${returnId}/shipping-method/${shippingActionId}`,
          adminHeaders
        )

        expect(result.data.order_preview.shipping_methods).toHaveLength(1)

        // recreate shipping
        result = await api.post(
          `/admin/returns/${returnId}/shipping-method`,
          {
            shipping_option_id: returnShippingOption.id,
          },
          adminHeaders
        )

        // updates the shipping method price
        const updateShippingActionId =
          result.data.order_preview.shipping_methods[1].actions[0].id
        result = await api.post(
          `/admin/returns/${returnId}/shipping-method/${updateShippingActionId}`,
          {
            custom_amount: 1002,
            internal_note: "cx agent note",
          },
          adminHeaders
        )

        expect(result.data.order_preview.shipping_methods).toHaveLength(2)
        expect(result.data.order_preview.shipping_methods[1]).toEqual(
          expect.objectContaining({
            id: expect.any(String),
            name: "Return shipping",
            amount: 1002,
            subtotal: 1002,
            total: 1002,
            actions: [
              expect.objectContaining({
                internal_note: "cx agent note",
              }),
            ],
          })
        )

        expect(result.data.order_preview.summary).toEqual(
          expect.objectContaining({
            pending_difference: 61 + 1002, // original total + newly added shipping
          })
        )

        result = await api.post(
          `/admin/returns/${returnId}/request`,
          {},
          adminHeaders
        )

        expect(result.data.return).toEqual(
          expect.objectContaining({
            id: returnId,
            status: "requested",
            requested_at: expect.any(String),
            items: [
              expect.objectContaining({
                reason: expect.objectContaining({
                  id: returnReason.id,
                  value: "return-reason-test",
                  label: "Test return reason",
                  description: "This is the reason description!!!",
                }),
              }),
            ],
          })
        )

        const return_ = (
          await api.get(
            `/admin/returns/${returnId}?fields=*fulfillments,*fulfillments.items`,
            adminHeaders
          )
        ).data.return

        // return fulfillment is created for the return
        expect(return_.fulfillments).toHaveLength(1)
        expect(return_.fulfillments[0]).toEqual(
          expect.objectContaining({
            id: expect.any(String),
            location_id: location.id,
            packed_at: null,
            shipped_at: null,
            marked_shipped_by: null,
            delivered_at: null,
            canceled_at: null,
            data: {},
            requires_shipping: true,
            provider_id: "manual_test-provider",
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                line_item_id: item.id,
                inventory_item_id: null,
                fulfillment_id: return_.fulfillments[0].id,
                quantity: 2,
              }),
            ]),
          })
        )
        expect(result.data.order_preview).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                unit_price: 25,
                quantity: 2,
                subtotal: 50,
                total: 50,
                fulfilled_total: 50,
                return_requested_total: 50,
              }),
            ]),
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                name: "Return shipping",
                amount: 1002,
                subtotal: 1002,
                total: 1002,
              }),
            ]),
          })
        )

        // The order preview endpoint should still return the order in case the change has been completed
        orderPreview = await api.get(
          `/admin/orders/${order.id}/preview`,
          adminHeaders
        )

        expect(orderPreview.data.order).toEqual(
          expect.objectContaining({
            id: order.id,
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: "Custom Item 2",
                unit_price: 25,
                quantity: 2,
                subtotal: 50,
                total: 50,
                fulfilled_total: 50,
                return_requested_total: 50,
              }),
            ]),
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                name: "Return shipping",
                amount: 1002,
                subtotal: 1002,
                total: 1002,
              }),
            ]),
          })
        )
      })

      it("should cancel a return request", async () => {
        let result = await api.post(
          "/admin/returns",
          {
            order_id: order.id,
            description: "Test",
          },
          adminHeaders
        )

        const returnId = result.data.return.id

        const item = order.items[0]
        await api.post(
          `/admin/returns/${returnId}/request-items`,
          {
            items: [
              {
                id: item.id,
                quantity: 2,
                reason_id: returnReason.id,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/returns/${returnId}/shipping-method`,
          {
            shipping_option_id: returnShippingOption.id,
          },
          adminHeaders
        )

        await api.delete(`/admin/returns/${returnId}/request`, adminHeaders)

        const returnShippingMethods = await getContainer()
          .resolve(Modules.ORDER)
          .listOrderShippingMethods({
            shipping_option_id: returnShippingOption.id,
          })

        expect(returnShippingMethods).toHaveLength(0)

        result = await api
          .post(`/admin/returns/${returnId}/request`, {}, adminHeaders)
          .catch((e) => e)

        expect(result.response.status).toEqual(404)
        expect(result.response.data.message).toEqual(
          `Return id not found: ${returnId}`
        )
      })

      describe("should request a return and receive if", () => {
        let returnId
        beforeEach(async () => {
          let result = await api.post(
            "/admin/returns",
            {
              order_id: order.id,
              description: "Test",
              location_id: location.id,
            },
            adminHeaders
          )

          returnId = result.data.return.id
          const item = order.items[0]
          await api.post(
            `/admin/returns/${returnId}/request-items`,
            {
              items: [
                {
                  id: item.id,
                  quantity: 2,
                  reason_id: returnReason.id,
                },
              ],
            },
            adminHeaders
          )
          await api.post(
            `/admin/returns/${returnId}/shipping-method`,
            {
              shipping_option_id: returnShippingOption.id,
            },
            adminHeaders
          )
          await api.post(`/admin/returns/${returnId}/request`, {}, adminHeaders)
        })

        it("should receive the return", async () => {
          let inventoryLevel = (
            await api.get(
              `/admin/inventory-items/${inventoryItem.id}/location-levels?location_id[]=${location.id}`,
              adminHeaders
            )
          ).data.inventory_levels

          // we had 2 items in stock that were reserved for the order and then fulfilled
          expect(inventoryLevel[0].stocked_quantity).toEqual(0)

          let result = await api.post(
            `/admin/returns/${returnId}/receive`,
            {
              internal_note: "Test internal note",
            },
            adminHeaders
          )

          expect(result.data.order.order_change).toEqual(
            expect.objectContaining({
              return_id: returnId,
              change_type: "return_receive",
              status: "pending",
              internal_note: "Test internal note",
            })
          )

          const item = order.items[0]
          result = await api.post(
            `/admin/returns/${returnId}/receive-items`,
            {
              items: [
                {
                  id: item.id,
                  quantity: 1,
                },
              ],
            },
            adminHeaders
          )

          expect(result.data.order_preview).toEqual(
            expect.objectContaining({
              id: order.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  detail: expect.objectContaining({
                    quantity: 2,
                    return_requested_quantity: 1,
                    return_received_quantity: 1,
                    return_dismissed_quantity: 0,
                    written_off_quantity: 0,
                  }),
                }),
              ]),
            })
          )

          const receiveItemActionId =
            result.data.order_preview.items[0].actions[0].id

          // invalid update (quantity 0)
          result = await api
            .post(
              `/admin/returns/${returnId}/receive-items/${receiveItemActionId}`,
              {
                quantity: 0,
              },
              adminHeaders
            )
            .catch((e) => e)

          expect(result.response.data.message).toEqual(
            `Quantity to receive return of item ${item.id} is required.`
          )

          result = await api.post(
            `/admin/returns/${returnId}/dismiss-items`,
            {
              items: [
                {
                  id: item.id,
                  quantity: 1,
                },
              ],
            },
            adminHeaders
          )

          expect(result.data.order_preview).toEqual(
            expect.objectContaining({
              id: order.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  detail: expect.objectContaining({
                    quantity: 2,
                    return_requested_quantity: 0,
                    return_received_quantity: 1,
                    return_dismissed_quantity: 1,
                    written_off_quantity: 1,
                  }),
                }),
              ]),
            })
          )

          result = await api.post(
            `/admin/returns/${returnId}/receive/confirm`,
            {},
            adminHeaders
          )

          expect(result.data.return).toEqual(
            expect.objectContaining({
              items: [
                expect.objectContaining({
                  received_quantity: 2,
                  damaged_quantity: 1,
                }),
              ],
            })
          )

          inventoryLevel = (
            await api.get(
              `/admin/inventory-items/${inventoryItem.id}/location-levels?location_id[]=${location.id}`,
              adminHeaders
            )
          ).data.inventory_levels
          expect(inventoryLevel[0].stocked_quantity).toEqual(1)
        })

        it("should receive the return in multiple batches", async () => {
          const item = order.items[0]

          await api.post(`/admin/returns/${returnId}/receive`, {}, adminHeaders)
          await api.post(
            `/admin/returns/${returnId}/receive-items`,
            { items: [{ id: item.id, quantity: 1 }] },
            adminHeaders
          )
          let result = await api.post(
            `/admin/returns/${returnId}/receive/confirm`,
            {},
            adminHeaders
          )

          expect(result.data.return).toEqual(
            expect.objectContaining({
              status: "partially_received",
              items: [
                expect.objectContaining({
                  received_quantity: 1,
                  damaged_quantity: 0,
                }),
              ],
            })
          )

          await api.post(`/admin/returns/${returnId}/receive`, {}, adminHeaders)
          await api.post(
            `/admin/returns/${returnId}/receive-items`,
            { items: [{ id: item.id, quantity: 1 }] },
            adminHeaders
          )
          result = await api.post(
            `/admin/returns/${returnId}/receive/confirm`,
            {},
            adminHeaders
          )

          expect(result.data.return).toEqual(
            expect.objectContaining({
              status: "received",
              items: [
                expect.objectContaining({
                  received_quantity: 2,
                  damaged_quantity: 0,
                }),
              ],
            })
          )

          const inventoryLevel = (
            await api.get(
              `/admin/inventory-items/${inventoryItem.id}/location-levels?location_id[]=${location.id}`,
              adminHeaders
            )
          ).data.inventory_levels
          expect(inventoryLevel[0].stocked_quantity).toEqual(2)
        })

        it.each([
          {
            name: "damaged then received",
            batches: ["dismiss-items", "receive-items"],
            damaged: 1,
            stocked: 1,
          },
          {
            name: "damaged in both batches",
            batches: ["dismiss-items", "dismiss-items"],
            damaged: 2,
            stocked: 0,
          },
        ])(
          "should accumulate damaged quantity across batches ($name)",
          async ({ batches, damaged, stocked }) => {
            const item = order.items[0]
            let result

            for (const [i, route] of batches.entries()) {
              await api.post(
                `/admin/returns/${returnId}/receive`,
                {},
                adminHeaders
              )
              await api.post(
                `/admin/returns/${returnId}/${route}`,
                { items: [{ id: item.id, quantity: 1 }] },
                adminHeaders
              )
              result = await api.post(
                `/admin/returns/${returnId}/receive/confirm`,
                {},
                adminHeaders
              )

              if (i === 0) {
                expect(result.data.return).toEqual(
                  expect.objectContaining({
                    status: "partially_received",
                    items: [
                      expect.objectContaining({
                        received_quantity: 1,
                        damaged_quantity: 1,
                      }),
                    ],
                  })
                )
              }
            }

            expect(result.data.return).toEqual(
              expect.objectContaining({
                status: "received",
                items: [
                  expect.objectContaining({
                    received_quantity: 2,
                    damaged_quantity: damaged,
                  }),
                ],
              })
            )

            const inventoryLevel = (
              await api.get(
                `/admin/inventory-items/${inventoryItem.id}/location-levels?location_id[]=${location.id}`,
                adminHeaders
              )
            ).data.inventory_levels
            expect(inventoryLevel[0].stocked_quantity).toEqual(stocked)
          }
        )
      })

      describe("POST /admin/returns/:id/request", () => {
        let returnId

        beforeEach(async () => {
          let result = await api.post(
            "/admin/returns",
            {
              order_id: order.id,
              description: "Test",
              location_id: location.id,
            },
            adminHeaders
          )

          returnId = result.data.return.id
        })

        it("should confirm return request", async () => {
          const item = order.items[0]
          let result = (
            await api.post(
              `/admin/returns/${returnId}/request-items`,
              {
                items: [
                  {
                    id: item.id,
                    quantity: 2,
                    reason_id: returnReason.id,
                    internal_note: "Test note",
                  },
                ],
              },
              adminHeaders
            )
          ).data.order_preview

          result = (
            await api.post(
              `/admin/returns/${returnId}/request`,
              {},
              adminHeaders
            )
          ).data.return

          expect(result).toEqual(
            expect.objectContaining({
              id: returnId,
              status: "requested",
              requested_at: expect.any(String),
            })
          )
        })

        it("should confirm return request with shipping", async () => {
          const item = order.items[0]
          let result = (
            await api.post(
              `/admin/returns/${returnId}/request-items`,
              {
                items: [
                  {
                    id: item.id,
                    quantity: 2,
                    reason_id: returnReason.id,
                    internal_note: "Test note",
                  },
                ],
              },
              adminHeaders
            )
          ).data.order_preview

          result = (
            await api.post(
              `/admin/returns/${returnId}/shipping-method`,
              {
                shipping_option_id: returnShippingOption.id,
              },
              adminHeaders
            )
          ).data.order_preview

          expect(result).toEqual(
            expect.objectContaining({
              id: order.id,
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.any(String),
                  name: "Return shipping",
                  amount: 1000,
                  subtotal: 1000,
                  total: 1000,
                }),
              ]),
            })
          )

          result = (
            await api.post(
              `/admin/returns/${returnId}/request`,
              {},
              adminHeaders
            )
          ).data.return

          expect(result).toEqual(
            expect.objectContaining({
              id: returnId,
              status: "requested",
              requested_at: expect.any(String),
            })
          )
        })
      })

      describe("POST /admin/returns/:id/request", () => {
        let returnId

        beforeEach(async () => {
          let result = await api.post(
            "/admin/returns",
            {
              order_id: order.id,
              description: "Test",
              location_id: location.id,
            },
            adminHeaders
          )

          returnId = result.data.return.id
        })

        it("should confirm return request", async () => {
          const item = order.items[0]
          let result = (
            await api.post(
              `/admin/returns/${returnId}/request-items`,
              {
                items: [
                  {
                    id: item.id,
                    quantity: 2,
                    reason_id: returnReason.id,
                    internal_note: "Test note",
                  },
                ],
              },
              adminHeaders
            )
          ).data.order_preview

          result = (
            await api.post(
              `/admin/returns/${returnId}/request`,
              {},
              adminHeaders
            )
          ).data.return

          expect(result).toEqual(
            expect.objectContaining({
              id: returnId,
              status: "requested",
              requested_at: expect.any(String),
            })
          )
        })

        it("should confirm return request with shipping", async () => {
          const item = order.items[0]
          let result = (
            await api.post(
              `/admin/returns/${returnId}/request-items`,
              {
                items: [
                  {
                    id: item.id,
                    quantity: 2,
                    reason_id: returnReason.id,
                    internal_note: "Test note",
                  },
                ],
              },
              adminHeaders
            )
          ).data.order_preview

          result = (
            await api.post(
              `/admin/returns/${returnId}/shipping-method`,
              {
                shipping_option_id: returnShippingOption.id,
              },
              adminHeaders
            )
          ).data.order_preview

          expect(result).toEqual(
            expect.objectContaining({
              id: order.id,
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.any(String),
                  name: "Return shipping",
                  amount: 1000,
                  subtotal: 1000,
                  total: 1000,
                }),
              ]),
            })
          )

          result = (
            await api.post(
              `/admin/returns/${returnId}/request`,
              {},
              adminHeaders
            )
          ).data.return

          expect(result).toEqual(
            expect.objectContaining({
              id: returnId,
              status: "requested",
              requested_at: expect.any(String),
            })
          )
        })
      })

      describe("/admin/return-reasons/:id", () => {
        it("gets a return reason", async () => {
          let response = await api.get(
            `/admin/return-reasons/${returnReason.id}`,
            adminHeaders
          )
          const result = response.data.return_reason
          const keysInResponse = Object.keys(result)

          expect(response.status).toEqual(200)
          expect(keysInResponse).toEqual(
            expect.arrayContaining([
              "id",
              "created_at",
              "updated_at",
              "value",
              "description",
              "label",
            ])
          )
          expect(result).toEqual(
            expect.objectContaining({
              id: returnReason.id,
              value: "return-reason-test",
              label: "Test return reason",
              description: "This is the reason description!!!",
            })
          )
        })
        it("updates a return reason", async () => {
          let response = await api.post(
            `/admin/return-reasons/${returnReason.id}`,
            {
              value: "new-return-reason",
              label: "New return reason",
            },
            adminHeaders
          )
          expect(response.status).toEqual(200)
          expect(response.data.return_reason).toEqual(
            expect.objectContaining({
              id: returnReason.id,
              value: "new-return-reason",
              label: "New return reason",
              description: "This is the reason description!!!",
            })
          )
        })
        it("deletes a return reason", async () => {
          let response = await api.delete(
            `/admin/return-reasons/${returnReason.id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data).toEqual({
            id: returnReason.id,
            object: "return_reason",
            deleted: true,
          })
        })
      })
    })

    describe("Store Returns lifecycle", () => {
      it("should request a return", async () => {
        const createdReturn = (
          await api.post(
            "/store/returns",
            {
              order_id: order.id,
              items: [
                {
                  id: order.items[0].id,
                  quantity: 1,
                  reason_id: returnReason.id,
                },
                {
                  id: order.items[0].id,
                  quantity: 1,
                  reason_id: returnReasonTwo.id,
                },
              ],
              return_shipping: {
                option_id: returnShippingOption.id,
              },
            },
            storeHeaders
          )
        ).data.return

        expect(createdReturn).toEqual(
          expect.objectContaining({
            id: expect.any(String),
            order_id: order.id,
            status: ReturnStatus.REQUESTED,
            requested_at: expect.any(String),
            items: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                item_id: order.items[0].id,
                quantity: 1,
                reason_id: returnReason.id,
              }),
              expect.objectContaining({
                id: expect.any(String),
                item_id: order.items[0].id,
                quantity: 1,
                reason_id: returnReasonTwo.id,
              }),
            ]),
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                shipping_option_id: returnShippingOption.id,
                name: returnShippingOption.name,
              }),
            ]),
          })
        )

        // Regression: storefront-created returns used to have a null
        // requested_at, rendered as 01/01/1970 in the admin.
        expect(
          new Date(createdReturn.requested_at).getTime()
        ).toBeGreaterThan(0)
      })
    })
  },
})
