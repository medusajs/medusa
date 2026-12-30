import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ApiKeyType, ProductStatus } from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

medusaIntegrationTestRunner({
  env: { STORE_RELATIONS_LIMIT: "5" },
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Store routes expanding products", () => {
      let collection
      let tag
      let productType
      let product
      let inventoryItem1
      let inventoryItem2
      let location1
      let location2
      let publishableKey

      beforeEach(async () => {
        await createAdminUser(dbConnection, adminHeaders, getContainer())

        const shippingProfile = (
          await api.post(
            `/admin/shipping-profiles`,
            { name: "default", type: "default" },
            adminHeaders
          )
        ).data.shipping_profile

        inventoryItem1 = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "test-sku" },
            adminHeaders
          )
        ).data.inventory_item

        inventoryItem2 = (
          await api.post(
            `/admin/inventory-items`,
            { sku: "test-sku-2" },
            adminHeaders
          )
        ).data.inventory_item

        collection = (
          await api.post(
            "/admin/collections",
            { title: "test-collection" },
            adminHeaders
          )
        ).data.collection

        tag = (
          await api.post("/admin/product-tags", { value: "tag1" }, adminHeaders)
        ).data.product_tag

        productType = (
          await api.post(
            "/admin/product-types",
            { value: "type1" },
            adminHeaders
          )
        ).data.product_type

        product = (
          await api.post(
            "/admin/products",
            {
              title: "test product",
              status: ProductStatus.PUBLISHED,
              shipping_profile_id: shippingProfile.id,
              collection_id: collection.id,
              type_id: productType.id,
              tags: [{ id: tag.id }],
              options: [{ title: "size", values: ["large"] }],
              variants: [
                {
                  title: "test variant",
                  manage_inventory: true,
                  options: { size: "large" },
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItem1.id,
                      required_quantity: 1,
                    },
                    {
                      inventory_item_id: inventoryItem2.id,
                      required_quantity: 1,
                    },
                  ],
                  prices: [{ amount: 3000, currency_code: "usd" }],
                },
              ],
            },
            adminHeaders
          )
        ).data.product

        const [salesChannel1, salesChannel2] = await Promise.all(
          ["sales channel 1", "sales channel 2"].map(async (name) => {
            const salesChannel = (
              await api.post("/admin/sales-channels", { name }, adminHeaders)
            ).data.sales_channel

            await api.post(
              `/admin/sales-channels/${salesChannel.id}/products`,
              { add: [product.id] },
              adminHeaders
            )

            return salesChannel
          })
        )

        publishableKey = (
          await api.post(
            `/admin/api-keys`,
            { title: "Test publishable key", type: ApiKeyType.PUBLISHABLE },
            adminHeaders
          )
        ).data.api_key

        await api.post(
          `/admin/api-keys/${publishableKey.id}/sales-channels`,
          { add: [salesChannel1.id] },
          adminHeaders
        )

        const createLocation = async (name, salesChannelId) => {
          const location = (
            await api.post(`/admin/stock-locations`, { name }, adminHeaders)
          ).data.stock_location

          await api.post(
            `/admin/stock-locations/${location.id}/sales-channels`,
            { add: [salesChannelId] },
            adminHeaders
          )

          return location
        }

        location1 = await createLocation("location 1", salesChannel1.id)
        location2 = await createLocation("location 2", salesChannel1.id)
        const location3 = await createLocation("location 3", salesChannel2.id)

        for (const [inventoryItem, location, stocked_quantity] of [
          [inventoryItem1, location1, 20],
          [inventoryItem2, location2, 30],
          [inventoryItem1, location3, 40],
        ]) {
          await api.post(
            `/admin/inventory-items/${inventoryItem.id}/location-levels`,
            { location_id: location.id, stocked_quantity },
            adminHeaders
          )
        }
      })

      it("should only return location levels of stock locations linked to the requested sales channels", async () => {
        const fields =
          "id,products.id,products.variants.id,products.variants.inventory_items.inventory_item_id,products.variants.inventory_items.inventory.location_levels.*"
        const headers = { "x-publishable-api-key": publishableKey.token }

        const returnedProducts: any[] = []

        for (const [path, listKey, retrieveKey, id] of [
          ["collections", "collections", "collection", collection.id],
          ["product-tags", "product_tags", "product_tag", tag.id],
          ["product-types", "product_types", "product_type", productType.id],
        ]) {
          const listResponse = await api.get(
            `/store/${path}?fields=${fields}`,
            { headers }
          )
          const retrieveResponse = await api.get(
            `/store/${path}/${id}?fields=${fields}`,
            { headers }
          )

          const listed = listResponse.data[listKey].find((e) => e.id === id)

          for (const entity of [listed, retrieveResponse.data[retrieveKey]]) {
            returnedProducts.push(
              entity.products.find((p) => p.id === product.id)
            )
          }
        }

        expect(returnedProducts).toHaveLength(6)

        for (const returnedProduct of returnedProducts) {
          const levelsByItem = Object.fromEntries(
            returnedProduct.variants
              .flatMap((v) => v.inventory_items)
              .map((item) => [
                item.inventory_item_id,
                item.inventory.location_levels,
              ])
          )

          expect(levelsByItem[inventoryItem1.id]).toEqual([
            expect.objectContaining({
              location_id: location1.id,
              stocked_quantity: 20,
            }),
          ])
          expect(levelsByItem[inventoryItem2.id]).toEqual([
            expect.objectContaining({
              location_id: location2.id,
              stocked_quantity: 30,
            }),
          ])
        }
      })

      it("should not return internal or inactive categories of the expanded products", async () => {
        const createCategory = async (name, data = {}) =>
          (
            await api.post(
              "/admin/product-categories",
              { name, is_active: true, ...data },
              adminHeaders
            )
          ).data.product_category

        const publicCategory = await createCategory("public category")
        const internalCategory = await createCategory("internal category", {
          is_internal: true,
        })
        const inactiveCategory = await createCategory("inactive category", {
          is_active: false,
        })

        await api.post(
          `/admin/products/${product.id}`,
          {
            categories: [publicCategory, internalCategory, inactiveCategory].map(
              ({ id }) => ({ id })
            ),
          },
          adminHeaders
        )

        const headers = { "x-publishable-api-key": publishableKey.token }

        for (const fields of [
          "id,*products.categories",
          encodeURIComponent("+products.categories.*"),
        ]) {
          const returnedProducts: any[] = []

          for (const [path, listKey, retrieveKey, id] of [
            ["collections", "collections", "collection", collection.id],
            ["product-tags", "product_tags", "product_tag", tag.id],
            ["product-types", "product_types", "product_type", productType.id],
          ]) {
            const listResponse = await api.get(
              `/store/${path}?fields=${fields}`,
              { headers }
            )
            const retrieveResponse = await api.get(
              `/store/${path}/${id}?fields=${fields}`,
              { headers }
            )

            const listed = listResponse.data[listKey].find((e) => e.id === id)

            for (const entity of [listed, retrieveResponse.data[retrieveKey]]) {
              returnedProducts.push(
                entity.products.find((p) => p.id === product.id)
              )
            }
          }

          expect(returnedProducts).toHaveLength(6)

          for (const returnedProduct of returnedProducts) {
            expect(returnedProduct.categories).toEqual([
              expect.objectContaining({
                id: publicCategory.id,
                name: "public category",
              }),
            ])
          }
        }
      })
    })
  },
})
