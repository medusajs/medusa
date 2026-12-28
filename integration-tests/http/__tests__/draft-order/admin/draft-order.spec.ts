import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { HttpTypes } from "@medusajs/types"
import {
  ApiKeyType,
  ChangeActionType,
  ModuleRegistrationName,
  PriceListStatus,
  PriceListType,
  ProductStatus,
  PromotionStatus,
  PromotionType,
} from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import { setupTaxStructure } from "../../../../modules/__tests__/fixtures"

jest.setTimeout(300000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let region: HttpTypes.AdminRegion
    let salesChannel: HttpTypes.AdminSalesChannel
    let stockLocation: HttpTypes.AdminStockLocation
    let testDraftOrder: HttpTypes.AdminDraftOrder
    let shippingOption: HttpTypes.AdminShippingOption
    let shippingOptionHeavy: HttpTypes.AdminShippingOption
    let apiKey: HttpTypes.AdminApiKeyResponse["api_key"]
    let userId: string

    beforeAll(async () => {
      const container = getContainer()

      await setupTaxStructure(container.resolve(ModuleRegistrationName.TAX))
      userId = await createAdminUser(
        dbConnection,
        adminHeaders,
        container
      ).then((res) => res.user.id)

      region = (
        await api.post(
          `/admin/regions`,
          {
            name: "USA",
            currency_code: "usd",
            countries: ["US"],
          },
          adminHeaders
        )
      ).data.region

      salesChannel = (
        await api.post("/admin/sales-channels", { name: "test" }, adminHeaders)
      ).data.sales_channel

      stockLocation = (
        await api.post(
          `/admin/stock-locations`,
          { name: "test location" },
          adminHeaders
        )
      ).data.stock_location

      const shippingProfile = (
        await api.post(
          `/admin/shipping-profiles`,
          { name: "test shipping profile", type: "default" },
          adminHeaders
        )
      ).data.shipping_profile

      const shippingProfileHeavy = (
        await api.post(
          `/admin/shipping-profiles`,
          { name: "test shipping profile heavy", type: "heavy" },
          adminHeaders
        )
      ).data.shipping_profile

      const fulfillmentSets = (
        await api.post(
          `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
          {
            name: `Test-${shippingProfile.id}`,
            type: "test-type",
          },
          adminHeaders
        )
      ).data.stock_location.fulfillment_sets

      const fulfillmentSet = (
        await api.post(
          `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
          {
            name: `Test-${shippingProfile.id}`,
            geo_zones: [{ type: "country", country_code: "us" }],
          },
          adminHeaders
        )
      ).data.fulfillment_set

      await api.post(
        `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
        { add: ["manual_test-provider"] },
        adminHeaders
      )

      await api.post(
        `/admin/stock-locations/${stockLocation.id}/sales-channels`,
        { add: [salesChannel.id] },
        adminHeaders
      )

      shippingOption = (
        await api.post(
          `/admin/shipping-options`,
          {
            name: `Test shipping option ${fulfillmentSet.id}`,
            service_zone_id: fulfillmentSet.service_zones[0].id,
            shipping_profile_id: shippingProfile.id,
            provider_id: "manual_test-provider",
            price_type: "flat",
            type: {
              label: "Test type",
              description: "Test description",
              code: "test-code",
            },
            prices: [{ currency_code: "usd", amount: 5 }],
            rules: [],
          },
          adminHeaders
        )
      ).data.shipping_option

      shippingOptionHeavy = (
        await api.post(
          `/admin/shipping-options`,
          {
            name: `Test shipping option ${fulfillmentSet.id}`,
            service_zone_id: fulfillmentSet.service_zones[0].id,
            shipping_profile_id: shippingProfileHeavy.id,
            provider_id: "manual_test-provider",
            price_type: "flat",
            type: {
              label: "Test type",
              description: "Test description",
              code: "test-code",
            },
            prices: [{ currency_code: "usd", amount: 10 }],
            rules: [],
          },
          adminHeaders
        )
      ).data.shipping_option

      testDraftOrder = (
        await api.post(
          "/admin/draft-orders",
          {
            email: "test@test.com",
            region_id: region.id,
            sales_channel_id: salesChannel.id,
            shipping_address: {
              address_1: "123 Main St",
              city: "Anytown",
              country_code: "US",
              postal_code: "12345",
              first_name: "John",
            },
          },
          adminHeaders
        )
      ).data.draft_order

      await dbUtils.snapshot()
    })

    describe("GET /draft-orders", () => {
      it("should get a list of draft orders", async () => {
        const response = await api.get("/admin/draft-orders", adminHeaders)

        expect(response.status).toBe(200)
        expect(response.data.draft_orders).toBeDefined()
        expect(response.data.draft_orders.length).toBe(1)
        expect(response.data.draft_orders).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              email: "test@test.com",
            }),
          ])
        )
      })
    })

    describe("POST /draft-orders", () => {
      it("should create a draft order", async () => {
        const response = await api.post(
          "/admin/draft-orders",
          {
            email: "test2@test.com",
            region_id: region.id,
          },
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order.email).toBe("test2@test.com")
        expect(response.data.draft_order.region_id).toBe(region.id)
      })

      it("should create a draft order without an email or customer_id", async () => {
        const response = await api.post(
          "/admin/draft-orders",
          {
            region_id: region.id,
          },
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order.email).toBeFalsy()
        expect(response.data.draft_order.customer_id).toBeFalsy()
        expect(response.data.draft_order.region_id).toBe(region.id)
      })
    })

    describe("GET /draft-orders/:id", () => {
      it("should get a draft order", async () => {
        const response = await api.get(
          `/admin/draft-orders/${testDraftOrder.id}`,
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order.email).toBe("test@test.com")
        expect(response.data.draft_order.region_id).toBe(region.id)
      })
    })

    describe("POST /draft-orders/:id", () => {
      it("should update a draft order", async () => {
        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}`,
          {
            email: "test_new@test.com",
          },
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order.email).toBe("test_new@test.com")
      })

      it("should use the secret key linked user to set created_by", async () => {
        apiKey = (
          await api.post(
            "/admin/api-keys",
            {
              title: "secret-key",
              type: ApiKeyType.SECRET,
            },
            adminHeaders
          )
        ).data.api_key

        const draftOrderResponse = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}`,
          {
            email: "test_new@test.com",
          },
          {
            headers: {
              Authorization: `Basic ${apiKey.token}`,
            },
          }
        )

        expect(draftOrderResponse.status).toBe(200)
        expect(draftOrderResponse.data.draft_order.email).toBe(
          "test_new@test.com"
        )

        const orderChange = (
          await api.get(
            `/admin/orders/${testDraftOrder.id}/changes`,
            adminHeaders
          )
        ).data.order_changes[0]

        expect(orderChange).toEqual(
          expect.objectContaining({
            created_by: userId,
          })
        )
      })
    })

    describe("DELETE /draft-orders/:id", () => {
      it("should delete a draft order", async () => {
        const response = await api.delete(
          `/admin/draft-orders/${testDraftOrder.id}`,
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data).toEqual(
          expect.objectContaining({
            id: testDraftOrder.id,
            object: "draft-order",
            deleted: true,
          })
        )
      })
    })

    describe("POST /draft-orders/:id/edit with a pending order transfer", () => {
      it("should not treat the pending transfer as a draft order edit", async () => {
        const container = getContainer()
        const [customer] = await container
          .resolve(ModuleRegistrationName.CUSTOMER)
          .createCustomers([{ email: "transfer@test.com", has_account: true }])

        // The transfer route rejects draft orders, so seed the change directly.
        await container
          .resolve(ModuleRegistrationName.ORDER)
          .createOrderChange({
            order_id: testDraftOrder.id,
            change_type: "transfer",
            actions: [
              {
                action: ChangeActionType.TRANSFER_CUSTOMER,
                reference: "customer",
                reference_id: customer.id,
                details: { token: "transfer-token" },
              },
            ],
          })

        const itemsError = await api
          .post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            { items: [] },
            adminHeaders
          )
          .catch((e) => e)

        expect(itemsError.response.status).toEqual(400)

        const confirmError = await api
          .post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
          .catch((e) => e)

        expect(confirmError.response.status).toEqual(400)

        const draftOrder = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}?fields=+customer_id`,
            adminHeaders
          )
        ).data.draft_order

        expect(draftOrder.customer_id).not.toEqual(customer.id)
      })
    })

    describe("POST /draft-orders/:id/convert-to-order", () => {
      let product
      let inventoryItemLarge
      let inventoryItemMedium

      beforeEach(async () => {
        inventoryItemLarge = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt-large" },
            adminHeaders
          )
        ).data.inventory_item

        inventoryItemMedium = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt-medium" },
            adminHeaders
          )
        ).data.inventory_item

        await api.post(
          `/admin/inventory-items/${inventoryItemLarge.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        await api.post(
          `/admin/inventory-items/${inventoryItemMedium.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        product = (
          await api.post(
            "/admin/products",
            {
              title: "Shirt",
              status: ProductStatus.PUBLISHED,
              options: [{ title: "size", values: ["large", "medium"] }],
              variants: [
                {
                  title: "L shirt",
                  options: { size: "large" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItemLarge.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [
                    {
                      currency_code: "usd",
                      amount: 10,
                    },
                  ],
                },
                {
                  title: "M shirt",
                  options: { size: "medium" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItemMedium.id,
                      required_quantity: 1,
                    },
                  ],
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
      })

      it("should convert a draft order to an order", async () => {
        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")
      })

      it("should recompute tax lines when the shipping address changes and carry the current jurisdiction's tax into the converted order", async () => {
        // Add an item under the US default jurisdiction (2%)
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "L shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const taxFields =
          "?fields=+tax_total,+items.tax_total,+items.tax_lines.rate"

        let draftOrder = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}${taxFields}`,
            adminHeaders
          )
        ).data.draft_order

        expect(draftOrder.items[0].tax_lines).toEqual([
          expect.objectContaining({ rate: 2 }),
        ])
        expect(draftOrder.items[0].tax_total).toBe(0.2)

        // Change the shipping address to the CA province jurisdiction (5%)
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}`,
          {
            shipping_address: {
              province: "CA",
            },
          },
          adminHeaders
        )

        // Tax lines should be recomputed to reflect the new jurisdiction
        draftOrder = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}${taxFields}`,
            adminHeaders
          )
        ).data.draft_order

        expect(draftOrder.items[0].tax_lines).toEqual([
          expect.objectContaining({ rate: 5 }),
        ])
        expect(draftOrder.items[0].tax_total).toBe(0.5)

        // Convert to order and confirm the placed order reflects the current jurisdiction
        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")

        const order = (
          await api.get(
            `/admin/orders/${response.data.order.id}${taxFields}`,
            adminHeaders
          )
        ).data.order

        expect(order.items[0].tax_lines).toEqual([
          expect.objectContaining({ rate: 5 }),
        ])
        expect(order.items[0].tax_total).toBe(0.5)
      })

      it("should create reservations on draft order to order conversion", async () => {
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "L shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "M shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        let reservations = (await api.get(`/admin/reservations`, adminHeaders))
          .data.reservations

        expect(reservations.length).toBe(0)

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        reservations = (await api.get(`/admin/reservations`, adminHeaders)).data
          .reservations

        expect(reservations.length).toBe(0)

        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        reservations = (await api.get(`/admin/reservations`, adminHeaders)).data
          .reservations

        expect(reservations).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              inventory_item_id: inventoryItemLarge.id,
              quantity: 1,
            }),
            expect.objectContaining({
              inventory_item_id: inventoryItemMedium.id,
              quantity: 1,
            }),
          ])
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")
      })

      it("should convert a draft order with a custom item (without variant_id) to an order", async () => {
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                title: "Custom Item",
                quantity: 2,
                unit_price: 1500,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")
      })

      it("should convert a draft order with both variant items and custom items to an order", async () => {
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "L shirt")
                  .id,
                quantity: 1,
              },
              {
                title: "Custom Item",
                quantity: 1,
                unit_price: 2000,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        let reservations = (await api.get(`/admin/reservations`, adminHeaders))
          .data.reservations

        expect(reservations.length).toBe(0)

        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        reservations = (await api.get(`/admin/reservations`, adminHeaders)).data
          .reservations

        expect(reservations).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              inventory_item_id: inventoryItemLarge.id,
              quantity: 1,
            }),
          ])
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")
      })
    })

    describe("POST /draft-orders/:id/edit/items/:item_id", () => {
      let product
      let inventoryItemLarge
      let inventoryItemMedium
      let inventoryItemSmall

      beforeEach(async () => {
        inventoryItemLarge = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt-large" },
            adminHeaders
          )
        ).data.inventory_item

        inventoryItemMedium = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt-medium" },
            adminHeaders
          )
        ).data.inventory_item

        inventoryItemSmall = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt-small" },
            adminHeaders
          )
        ).data.inventory_item

        await api.post(
          `/admin/inventory-items/${inventoryItemLarge.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        await api.post(
          `/admin/inventory-items/${inventoryItemMedium.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )
        await api.post(
          `/admin/inventory-items/${inventoryItemSmall.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        product = (
          await api.post(
            "/admin/products",
            {
              title: "Shirt",
              status: ProductStatus.PUBLISHED,
              options: [
                { title: "size", values: ["large", "medium", "small"] },
              ],
              variants: [
                {
                  title: "L shirt",
                  options: { size: "large" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItemLarge.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [
                    {
                      currency_code: "usd",
                      amount: 10,
                    },
                  ],
                },
                {
                  title: "M shirt",
                  options: { size: "medium" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItemMedium.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [
                    {
                      currency_code: "usd",
                      amount: 10,
                    },
                  ],
                },
                {
                  title: "S shirt",
                  options: { size: "small" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItemSmall.id,
                      required_quantity: 1,
                    },
                  ],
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
      })

      it("should not create reservations on draft order edit confirmation", async () => {
        let reservations = (await api.get(`/admin/reservations`, adminHeaders))
          .data.reservations

        expect(reservations.length).toBe(0)

        // 1. Create first edit and add items to it
        let edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "L shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "M shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        reservations = (await api.get(`/admin/reservations`, adminHeaders)).data
          .reservations

        expect(reservations.length).toBe(0)

        // Create second edit
        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        // Add item
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants.find((v) => v.title === "S shirt")
                  .id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        // Remove item
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items/item/${
            edit.items.find((i) => i.subtitle === "M shirt").id
          }`,
          { quantity: 0 },
          adminHeaders
        )

        // Update item
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items/item/${
            edit.items.find((i) => i.subtitle === "L shirt").id
          }`,
          { quantity: 2 },
          adminHeaders
        )

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        reservations = (await api.get(`/admin/reservations`, adminHeaders)).data
          .reservations

        expect(reservations.length).toBe(0)
      })

      it("should update item metadata", async () => {
        // Create edit
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        // Add item with initial metadata
        let orderPreview = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            {
              items: [
                {
                  variant_id: product.variants.find(
                    (v) => v.title === "L shirt"
                  ).id,
                  quantity: 1,
                  metadata: { initial: "value", custom_field: "original" },
                },
              ],
            },
            adminHeaders
          )
        ).data.draft_order_preview

        const itemToUpdate = orderPreview.items.find(
          (i) => i.subtitle === "L shirt"
        )
        expect(itemToUpdate.metadata).toEqual({
          initial: "value",
          custom_field: "original",
        })

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        // Update item with new metadata
        orderPreview = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items/item/${itemToUpdate.id}`,
            {
              quantity: 2,
              metadata: { updated: "metadata", custom_field: "modified" },
            },
            adminHeaders
          )
        ).data.draft_order_preview

        const updatedItem = orderPreview.items.find(
          (i) => i.subtitle === "L shirt"
        )
        expect(updatedItem.quantity).toBe(2)
        expect(updatedItem.metadata).toEqual({
          updated: "metadata",
          initial: "value",
          custom_field: "modified",
        })

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const order = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}`,
            adminHeaders
          )
        ).data.draft_order

        expect(
          order.items.find((i) => i.subtitle === "L shirt").metadata
        ).toEqual({
          updated: "metadata",
          initial: "value",
          custom_field: "modified",
        })
      })
    })

    describe("POST /draft-orders/:id/edit/promotions", () => {
      describe("with recompute adjustments", () => {
        let product
        let promotion

        beforeEach(async () => {
          product = (
            await api.post(
              "/admin/products",
              {
                title: "Promo product",
                status: ProductStatus.PUBLISHED,
                sales_channels: [{ id: salesChannel.id }],
                options: [{ title: "size", values: ["large", "small"] }],
                variants: [
                  {
                    title: "L shirt",
                    options: { size: "large" },
                    manage_inventory: false,
                    prices: [
                      {
                        currency_code: "usd",
                        amount: 1000,
                      },
                    ],
                  },
                  {
                    title: "S shirt",
                    options: { size: "small" },
                    manage_inventory: false,
                    prices: [
                      {
                        currency_code: "usd",
                        amount: 1000,
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          const promoCode = "recompute-test"

          promotion = (
            await api.post(
              "/admin/promotions",
              {
                code: promoCode,
                type: "standard",
                status: "active",
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "each",
                  currency_code: "usd",
                  value: 100,
                  max_quantity: 5,
                },
                is_automatic: false,
                is_tax_inclusive: true,
              },
              adminHeaders
            )
          ).data.promotion
        })

        it("should recompute adjustments when adding items after promotions", async () => {
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )

          let response = await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            {
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            },
            adminHeaders
          )

          let preview = response.data.draft_order_preview
          let firstItem = preview.items.find(
            (item) => item.variant_id === product.variants[0].id
          )

          expect(preview.discount_total).toBe(0)
          expect(firstItem?.discount_total ?? 0).toBe(0)
          expect(firstItem?.adjustments ?? []).toHaveLength(0)

          response = await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
            {
              promo_codes: [promotion.code],
            },
            adminHeaders
          )

          preview = response.data.draft_order_preview
          firstItem = preview.items.find(
            (item) => item.variant_id === product.variants[0].id
          )

          expect(preview.discount_total).toBe(100)
          expect(firstItem?.discount_total).toBe(100)
          expect(firstItem?.adjustments).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                code: promotion.code,
                amount: 100,
                promotion_id: promotion.id,
              }),
            ])
          )

          response = await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            {
              items: [{ variant_id: product.variants[1].id, quantity: 1 }],
            },
            adminHeaders
          )

          preview = response.data.draft_order_preview
          const itemsByVariant = new Map(
            preview.items.map((item) => [item.variant_id, item])
          )

          const firstItemAfter = itemsByVariant.get(product.variants[0].id)
          const secondItemAfter = itemsByVariant.get(product.variants[1].id)

          expect(preview.discount_total).toBe(200)
          expect(firstItemAfter?.discount_total).toBe(100)
          expect(secondItemAfter?.discount_total).toBe(100)
          expect(firstItemAfter?.adjustments).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                code: promotion.code,
                amount: 100,
                promotion_id: promotion.id,
              }),
            ])
          )
          expect(secondItemAfter?.adjustments).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                code: promotion.code,
                amount: 100,
                promotion_id: promotion.id,
              }),
            ])
          )
        })
      })

      describe("with shipping promotions", () => {
        let product
        let promotion

        beforeEach(async () => {
          product = (
            await api.post(
              "/admin/products",
              {
                title: "Shipping promo product",
                status: ProductStatus.PUBLISHED,
                sales_channels: [{ id: salesChannel.id }],
                options: [{ title: "size", values: ["large"] }],
                variants: [
                  {
                    title: "L shirt",
                    options: { size: "large" },
                    manage_inventory: false,
                    prices: [{ currency_code: "usd", amount: 10 }],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          promotion = (
            await api.post(
              "/admin/promotions",
              {
                code: "FREE-SHIPPING",
                type: "standard",
                status: "active",
                is_automatic: false,
                application_method: {
                  type: "percentage",
                  target_type: "shipping_methods",
                  allocation: "each",
                  currency_code: "usd",
                  value: 100,
                  max_quantity: 1,
                },
              },
              adminHeaders
            )
          ).data.promotion
        })

        it("should apply and remove shipping method adjustments for a shipping promotion", async () => {
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            { items: [{ variant_id: product.variants[0].id, quantity: 1 }] },
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods`,
            { shipping_option_id: shippingOption.id },
            adminHeaders
          )

          const preview = (
            await api.post(
              `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
              { promo_codes: [promotion.code] },
              adminHeaders
            )
          ).data.draft_order_preview

          expect(preview.shipping_methods[0].adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 5,
              promotion_id: promotion.id,
            }),
          ])

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          const fields =
            "+promotions.code,+shipping_discount_total,+shipping_methods.adjustments.*"

          let draftOrder = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=${fields}`,
              adminHeaders
            )
          ).data.draft_order

          expect(draftOrder.promotions).toEqual([
            expect.objectContaining({ code: promotion.code }),
          ])
          expect(draftOrder.shipping_discount_total).toBeGreaterThan(0)
          expect(draftOrder.shipping_methods[0].adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 5,
              promotion_id: promotion.id,
            }),
          ])

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
          await api.delete(
            `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
            { data: { promo_codes: [promotion.code] }, ...adminHeaders }
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          draftOrder = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=${fields}`,
              adminHeaders
            )
          ).data.draft_order

          expect(draftOrder.promotions).toEqual([])
          expect(draftOrder.shipping_discount_total).toBe(0)
          expect(draftOrder.shipping_methods[0].adjustments).toEqual([])
        })
      })

      describe("with automatic promotions", () => {
        let product

        beforeEach(async () => {
          product = (
            await api.post(
              "/admin/products",
              {
                title: "Automatic promo product",
                status: ProductStatus.PUBLISHED,
                sales_channels: [{ id: salesChannel.id }],
                options: [{ title: "size", values: ["large"] }],
                variants: [
                  {
                    title: "L shirt",
                    options: { size: "large" },
                    manage_inventory: false,
                    prices: [{ currency_code: "usd", amount: 1000 }],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product
        })

        it("should apply an eligible automatic item promotion when items are added and updated without a linked promotion", async () => {
          const promotion = (
            await api.post(
              "/admin/promotions",
              {
                code: "AUTO-ITEMS",
                type: "standard",
                status: "active",
                is_automatic: true,
                is_tax_inclusive: true,
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "each",
                  currency_code: "usd",
                  value: 100,
                  max_quantity: 5,
                },
              },
              adminHeaders
            )
          ).data.promotion

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )

          let preview = (
            await api.post(
              `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
              { items: [{ variant_id: product.variants[0].id, quantity: 1 }] },
              adminHeaders
            )
          ).data.draft_order_preview

          let item = preview.items.find(
            (i) => i.variant_id === product.variants[0].id
          )

          expect(item.adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 100,
              promotion_id: promotion.id,
            }),
          ])

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )

          preview = (
            await api.post(
              `/admin/draft-orders/${testDraftOrder.id}/edit/items/item/${item.id}`,
              { quantity: 2 },
              adminHeaders
            )
          ).data.draft_order_preview

          item = preview.items.find((i) => i.id === item.id)

          expect(item.adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 200,
              promotion_id: promotion.id,
            }),
          ])

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          const draftOrder = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=+discount_total,+items.adjustments.*`,
              adminHeaders
            )
          ).data.draft_order

          expect(draftOrder.discount_total).toBe(200)
          expect(draftOrder.items[0].adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 200,
              promotion_id: promotion.id,
            }),
          ])
        })

        it("should apply an eligible automatic shipping promotion when a shipping method is added without a linked promotion", async () => {
          const promotion = (
            await api.post(
              "/admin/promotions",
              {
                code: "AUTO-SHIPPING",
                type: "standard",
                status: "active",
                is_automatic: true,
                application_method: {
                  type: "percentage",
                  target_type: "shipping_methods",
                  allocation: "each",
                  currency_code: "usd",
                  value: 100,
                  max_quantity: 1,
                },
              },
              adminHeaders
            )
          ).data.promotion

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            { items: [{ variant_id: product.variants[0].id, quantity: 1 }] },
            adminHeaders
          )

          const preview = (
            await api.post(
              `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods`,
              { shipping_option_id: shippingOption.id },
              adminHeaders
            )
          ).data.draft_order_preview

          expect(preview.shipping_methods[0].adjustments).toEqual([
            expect.objectContaining({
              code: promotion.code,
              amount: 5,
              promotion_id: promotion.id,
            }),
          ])
        })
      })

      describe("when cancelling an edit", () => {
        let promotion

        beforeEach(async () => {
          promotion = (
            await api.post(
              "/admin/promotions",
              {
                code: "linked-promo",
                type: "standard",
                status: "active",
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "each",
                  currency_code: "usd",
                  value: 100,
                  max_quantity: 5,
                },
                is_automatic: false,
              },
              adminHeaders
            )
          ).data.promotion

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
            { promo_codes: [promotion.code] },
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
        })

        it("should keep a promotion already linked to the draft order when it is re-added and the edit is cancelled", async () => {
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
            { promo_codes: [promotion.code] },
            adminHeaders
          )
          await api.delete(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            adminHeaders
          )

          const draftOrder = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=+promotions.code`,
              adminHeaders
            )
          ).data.draft_order

          expect(draftOrder.promotions).toEqual([
            expect.objectContaining({ code: promotion.code }),
          ])
        })

        it("should not return null promotions when a linked promotion is deleted", async () => {
          await api.delete(`/admin/promotions/${promotion.id}`, adminHeaders)

          const draftOrder = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=+promotions.code`,
              adminHeaders
            )
          ).data.draft_order

          expect(draftOrder.promotions).toEqual([])
        })
      })

      describe("with promotion rules", () => {
        let taggedProduct
        let untaggedProduct
        let taggedVariant
        let untaggedVariant
        let tag
        let promotion

        beforeEach(async () => {
          tag = (
            await api.post(
              "/admin/product-tags",
              { value: "promo-tag" },
              adminHeaders
            )
          ).data.product_tag

          taggedProduct = (
            await api.post(
              "/admin/products",
              {
                title: "Tagged Shirt",
                status: ProductStatus.PUBLISHED,
                tags: [{ id: tag.id }],
                options: [{ title: "size", values: ["default"] }],
                variants: [
                  {
                    title: "Tagged Variant",
                    options: { size: "default" },
                    manage_inventory: false,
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

          untaggedProduct = (
            await api.post(
              "/admin/products",
              {
                title: "Untagged Shirt",
                status: ProductStatus.PUBLISHED,
                options: [{ title: "size", values: ["default"] }],
                variants: [
                  {
                    title: "Untagged Variant",
                    options: { size: "default" },
                    manage_inventory: false,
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

          taggedVariant = taggedProduct.variants[0]
          untaggedVariant = untaggedProduct.variants[0]

          promotion = (
            await api.post(
              `/admin/promotions`,
              {
                code: "TAG_ONLY_PROMO",
                type: PromotionType.STANDARD,
                status: PromotionStatus.ACTIVE,
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "each",
                  value: 5,
                  max_quantity: 1,
                  currency_code: "usd",
                  target_rules: [
                    {
                      attribute: "items.product.tags.id",
                      operator: "in",
                      values: [tag.id],
                    },
                  ],
                },
              },
              adminHeaders
            )
          ).data.promotion
        })

        it("should apply the promotion only to items matching the product tag rule", async () => {
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            {
              items: [
                {
                  variant_id: taggedVariant.id,
                  quantity: 1,
                },
                {
                  variant_id: untaggedVariant.id,
                  quantity: 1,
                },
              ],
            },
            adminHeaders
          )

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )

          const response = await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/promotions`,
            { promo_codes: [promotion.code] },
            adminHeaders
          )

          expect(response.status).toBe(200)

          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )

          const order = (
            await api.get(
              `/admin/draft-orders/${testDraftOrder.id}?fields=+discount_total,+item_discount_total,+items.discount_total,+items.discount_tax_total,+items.adjustments.*`,
              adminHeaders
            )
          ).data.draft_order

          const preview = response.data.draft_order_preview
          const taggedItem = preview.items.find(
            (item) => item.product_id === taggedProduct.id
          )
          const untaggedItem = preview.items.find(
            (item) => item.product_id === untaggedProduct.id
          )

          expect(taggedItem?.adjustments?.length).toBe(1)
          expect(taggedItem?.adjustments?.[0]).toEqual(
            expect.objectContaining({
              code: promotion.code,
            })
          )
          expect(untaggedItem?.adjustments?.length ?? 0).toBe(0)
          const taggedDiscountTotal = taggedItem?.discount_total ?? 0
          // 5 * (1 + taxRate / 100)
          expect(taggedDiscountTotal).toBe(5.1)
          expect(preview.item_discount_total).toBe(5.1)
          expect(preview.discount_total).toBe(5.1)
          expect(untaggedItem?.discount_total ?? 0).toBe(0)

          const taggedOrderItem = order.items.find(
            (item) => item.product_id === taggedProduct.id
          )
          const untaggedOrderItem = order.items.find(
            (item) => item.product_id === untaggedProduct.id
          )

          expect(taggedOrderItem?.adjustments?.length).toBe(1)
          expect(taggedOrderItem?.adjustments?.[0]).toEqual(
            expect.objectContaining({
              code: promotion.code,
            })
          )
          expect(untaggedOrderItem?.adjustments?.length ?? 0).toBe(0)
          expect(order.item_discount_total).toBe(5.1)
          expect(order.discount_total).toBe(5.1)
        })
      })
    })

    describe("DELETE /draft-orders/:id/shipping-options/methods/:method_id", () => {
      let product
      let edit

      beforeEach(async () => {
        const inventoryItem = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt" },
            adminHeaders
          )
        ).data.inventory_item

        await api.post(
          `/admin/inventory-items/${inventoryItem.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        product = (
          await api.post(
            "/admin/products",
            {
              title: "Shirt",
              status: ProductStatus.PUBLISHED,
              options: [{ title: "size", values: ["large", "small"] }],
              variants: [
                {
                  title: "L shirt",
                  options: { size: "large" },
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItem.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [
                    {
                      currency_code: "usd",
                      amount: 10,
                    },
                  ],
                },
                {
                  title: "S shirt",
                  options: { size: "small" },
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItem.id,
                      required_quantity: 1,
                    },
                  ],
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

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [{ variant_id: product.variants[0].id, quantity: 1 }],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods`,
          {
            shipping_option_id: shippingOption.id,
          },
          adminHeaders
        )

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview
      })

      it("should delete a shipping method from the draft order", async () => {
        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        const response = await api.delete(
          `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods/method/${edit.shipping_methods[0].id}`,
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order_preview.shipping_methods.length).toBe(
          0
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const order = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}`,
            adminHeaders
          )
        ).data.draft_order

        expect(order.shipping_methods.length).toBe(0)
      })

      it("should ensure that the shipping method is removed from the order and tax lines are updated with multiple shipping methods", async () => {
        /**
         * Add Heavy SO
         */

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods`,
          {
            shipping_option_id: shippingOptionHeavy.id,
          },
          adminHeaders
        )

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        /**
         * Tax rate -> 2%
         *
         * One product -> 10$
         * Shipping method 1 -> 5$
         * Shipping method 2 -> 10$
         */

        expect(edit).toEqual(
          expect.objectContaining({
            total: 25.5,
            subtotal: 25,
            tax_total: 0.5,

            items: [
              expect.objectContaining({
                subtotal: 10,
                total: 10.2,
                tax_total: 0.2,
                tax_lines: [
                  expect.objectContaining({
                    rate: 2,
                  }),
                ],
              }),
            ],
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                shipping_option_id: shippingOption.id,
                amount: 5,
                subtotal: 5,
                total: 5.1,
                tax_total: 0.1,
              }),
              expect.objectContaining({
                shipping_option_id: shippingOptionHeavy.id,
                amount: 10,
                subtotal: 10,
                total: 10.2,
                tax_total: 0.2,
              }),
            ]),
          })
        )

        /**
         * Remove Heavy shipping method
         */

        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        const response = await api.delete(
          `/admin/draft-orders/${
            testDraftOrder.id
          }/edit/shipping-methods/method/${
            edit.shipping_methods.find(
              (sm) => sm.shipping_option_id === shippingOptionHeavy.id
            ).id
          }`,
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order_preview.shipping_methods.length).toBe(
          1
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const order = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}?fields=+total,+subtotal,+tax_total,+items.subtotal,+items.total,+items.tax_total,+shipping_methods.amount,+shipping_methods.subtotal,+shipping_methods.total,+shipping_methods.tax_total`,
            adminHeaders
          )
        ).data.draft_order

        expect(order).toEqual(
          expect.objectContaining({
            total: 15.3,
            subtotal: 15,
            tax_total: 0.3,

            items: [
              expect.objectContaining({
                subtotal: 10,
                total: 10.2,
                tax_total: 0.2,
                tax_lines: [
                  expect.objectContaining({
                    rate: 2,
                  }),
                ],
              }),
            ],
            shipping_methods: expect.arrayContaining([
              expect.objectContaining({
                shipping_option_id: shippingOption.id,
                amount: 5,
                subtotal: 5,
                total: 5.1,
                tax_total: 0.1,
              }),
            ]),
          })
        )
      })

      it("should mark an existing shipping method as custom amount when updated with a custom_amount", async () => {
        edit = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit`,
            {},
            adminHeaders
          )
        ).data.draft_order_preview

        const methodId = edit.shipping_methods[0].id

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods/method/${methodId}`,
          { custom_amount: 15 },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const order = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}?fields=+shipping_methods.amount,+shipping_methods.is_custom_amount`,
            adminHeaders
          )
        ).data.draft_order

        expect(order.shipping_methods).toEqual([
          expect.objectContaining({
            id: methodId,
            amount: 15,
            is_custom_amount: true,
          }),
        ])
      })

      it("should save metadata and description when adding a shipping method", async () => {
        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )

        const preview = (
          await api.post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/shipping-methods`,
            {
              shipping_option_id: shippingOptionHeavy.id,
              description: "Leave at the door",
              metadata: { delivery_option: "pickup" },
            },
            adminHeaders
          )
        ).data.draft_order_preview

        const addedMethod = preview.shipping_methods.find(
          (method) => method.shipping_option_id === shippingOptionHeavy.id
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const order = (
          await api.get(
            `/admin/draft-orders/${testDraftOrder.id}?fields=+shipping_methods.metadata,+shipping_methods.description`,
            adminHeaders
          )
        ).data.draft_order

        expect(
          order.shipping_methods.find((method) => method.id === addedMethod.id)
        ).toEqual(
          expect.objectContaining({
            description: "Leave at the door",
            metadata: { delivery_option: "pickup" },
          })
        )
      })
    })

    describe("POST /draft-orders/:id/edit/items", () => {
      let customer
      let customerGroup
      let draftOrder
      let product

      beforeEach(async () => {
        const inventoryItem = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "shirt" },
            adminHeaders
          )
        ).data.inventory_item

        await api.post(
          `/admin/inventory-items/${inventoryItem.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 10,
          },
          adminHeaders
        )

        product = (
          await api.post(
            "/admin/products",
            {
              title: "Shirt",
              status: ProductStatus.PUBLISHED,
              options: [{ title: "size", values: ["large"] }],
              variants: [
                {
                  title: "L shirt",
                  options: { size: "large" },
                  manage_inventory: true,
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItem.id,
                      required_quantity: 1,
                    },
                  ],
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

        customer = (
          await api.post(
            "/admin/customers",
            {
              first_name: "Tony",
              last_name: "Stark",
              email: "tony@stark-industries.com",
            },
            adminHeaders
          )
        ).data.customer

        customerGroup = (
          await api.post(
            "/admin/customer-groups",
            { name: "VIP" },
            adminHeaders
          )
        ).data.customer_group

        await api.post(
          `/admin/customer-groups/${customerGroup.id}/customers`,
          { add: [customer.id] },
          adminHeaders
        )

        await api.post(
          `/admin/price-lists`,
          {
            title: "VIP price list",
            description: "test",
            status: PriceListStatus.ACTIVE,
            type: PriceListType.SALE,
            prices: [
              {
                amount: 2,
                currency_code: "usd",
                variant_id: product.variants[0].id,
              },
            ],
            rules: {
              "customer.groups.id": [customerGroup.id],
            },
          },
          adminHeaders
        )

        draftOrder = (
          await api.post(
            "/admin/draft-orders",
            {
              customer_id: customer.id,
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              shipping_address: {
                address_1: "123 Main St",
                city: "Anytown",
                country_code: "US",
                postal_code: "12345",
                first_name: "Tony",
              },
            },
            adminHeaders
          )
        ).data.draft_order
      })

      it("should apply price from price list associated to a customer group when customer rules match", async () => {
        await api.post(
          `/admin/draft-orders/${draftOrder.id}/edit`,
          {},
          adminHeaders
        )

        const response = await api.post(
          `/admin/draft-orders/${draftOrder.id}/edit/items`,
          {
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
              },
            ],
          },
          adminHeaders
        )

        const preview = response.data.draft_order_preview

        expect(response.status).toBe(200)
        expect(preview.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              variant_id: product.variants[0].id,
              unit_price: 2,
              compare_at_unit_price: 10,
              quantity: 1,
            }),
          ])
        )
      })

      it("should apply price from price list associated to a customer group when items are provided at draft order creation", async () => {
        const created = (
          await api.post(
            "/admin/draft-orders",
            {
              customer_id: customer.id,
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              shipping_address: {
                address_1: "123 Main St",
                city: "Anytown",
                country_code: "US",
                postal_code: "12345",
                first_name: "Tony",
              },
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
            adminHeaders
          )
        ).data.draft_order

        const draftOrderWithItems = (
          await api.get(
            `/admin/draft-orders/${created.id}?fields=*items`,
            adminHeaders
          )
        ).data.draft_order

        expect(draftOrderWithItems.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              variant_id: product.variants[0].id,
              unit_price: 2,
              quantity: 1,
            }),
          ])
        )
      })
    })

    describe("POST /draft-orders/:id/edit/items - allow_backorder", () => {
      let outOfStockProduct
      let outOfStockInventoryItem

      beforeEach(async () => {
        outOfStockInventoryItem = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "out-of-stock-sku" },
            adminHeaders
          )
        ).data.inventory_item

        // A location level exists for the sales channel, but with no
        // available stock, so the variant is out of stock.
        await api.post(
          `/admin/inventory-items/${outOfStockInventoryItem.id}/location-levels`,
          {
            location_id: stockLocation.id,
            stocked_quantity: 0,
          },
          adminHeaders
        )

        outOfStockProduct = (
          await api.post(
            "/admin/products",
            {
              title: "Out of stock product",
              status: ProductStatus.PUBLISHED,
              options: [{ title: "size", values: ["large"] }],
              variants: [
                {
                  title: "L shirt",
                  options: { size: "large" },
                  manage_inventory: true,
                  allow_backorder: false,
                  inventory_items: [
                    {
                      inventory_item_id: outOfStockInventoryItem.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [{ currency_code: "usd", amount: 10 }],
                },
              ],
            },
            adminHeaders
          )
        ).data.product

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit`,
          {},
          adminHeaders
        )
      })

      it("should not allow adding an out-of-stock variant without allow_backorder", async () => {
        const variantId = outOfStockProduct.variants[0].id

        const error = await api
          .post(
            `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
            { items: [{ variant_id: variantId, quantity: 1 }] },
            adminHeaders
          )
          .catch((e) => e)

        expect(error.response.status).toBe(400)
        expect(error.response.data.message).toContain(
          "does not have the required inventory"
        )
      })

      it("should allow adding an out-of-stock variant when allow_backorder is true on the item", async () => {
        const variantId = outOfStockProduct.variants[0].id

        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              { variant_id: variantId, quantity: 1, allow_backorder: true },
            ],
          },
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.draft_order_preview.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              variant_id: variantId,
              quantity: 1,
            }),
          ])
        )
      })

      it("should convert a draft order with an out-of-stock item added with allow_backorder", async () => {
        const variantId = outOfStockProduct.variants[0].id

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/items`,
          {
            items: [
              { variant_id: variantId, quantity: 2, allow_backorder: true },
            ],
          },
          adminHeaders
        )

        await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/edit/confirm`,
          {},
          adminHeaders
        )

        const response = await api.post(
          `/admin/draft-orders/${testDraftOrder.id}/convert-to-order`,
          {},
          adminHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.order.status).toBe("pending")

        const reservations = (
          await api.get(
            `/admin/reservations?inventory_item_id[]=${outOfStockInventoryItem.id}`,
            adminHeaders
          )
        ).data.reservations

        expect(reservations).toEqual([
          expect.objectContaining({
            inventory_item_id: outOfStockInventoryItem.id,
            quantity: 2,
          }),
        ])
      })
    })
  },
})
