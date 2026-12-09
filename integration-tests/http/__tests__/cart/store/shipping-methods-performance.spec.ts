import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  ProductStatus,
  PromotionStatus,
  PromotionType,
} from "@medusajs/utils"
import {
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { setupTaxStructure } from "../../../../modules/__tests__/fixtures"
import { createAuthenticatedCustomer } from "../../../../modules/helpers/create-authenticated-customer"
import { medusaTshirtProduct } from "../../../__fixtures__/product"

jest.setTimeout(100000)

const adminHeaders = { headers: { "x-medusa-access-token": "test_token" } }

const shippingAddressData = {
  address_1: "test address 1",
  city: "SF",
  country_code: "us",
  province: "CA",
  postal_code: "94016",
}

interface QueryStats {
  total: number
  byVerb: Record<string, number>
  byTable: Record<string, number>
  queries: string[]
  durationMs: number
}

function extractTable(sql: string): string {
  const match = sql.match(
    /(?:from|into|update)\s+(?:"[^"]+"\.)?"?([a-zA-Z0-9_]+)"?/i
  )
  return match ? match[1].toLowerCase() : "other"
}

function extractVerb(sql: string): string {
  const trimmed = sql.trim().toLowerCase()
  if (trimmed.startsWith("select")) return "SELECT"
  if (trimmed.startsWith("insert")) return "INSERT"
  if (trimmed.startsWith("update")) return "UPDATE"
  if (trimmed.startsWith("delete")) return "DELETE"
  if (trimmed.startsWith("begin")) return "BEGIN"
  if (trimmed.startsWith("commit")) return "COMMIT"
  if (trimmed.startsWith("rollback")) return "ROLLBACK"
  if (trimmed.startsWith("savepoint")) return "SAVEPOINT"
  if (trimmed.startsWith("release")) return "RELEASE"
  return trimmed.split(/\s+/)[0]?.toUpperCase() || "OTHER"
}

async function measureQueries<T>(
  pgConnection: any,
  fn: () => Promise<T>
): Promise<{ result: T; stats: QueryStats }> {
  const queries: string[] = []
  const byVerb: Record<string, number> = {}
  const byTable: Record<string, number> = {}

  const onQuery = (queryData: { sql: string }) => {
    const sql = queryData.sql || ""
    queries.push(sql)
    const verb = extractVerb(sql)
    byVerb[verb] = (byVerb[verb] || 0) + 1
    if (["SELECT", "INSERT", "UPDATE", "DELETE"].includes(verb)) {
      const table = extractTable(sql)
      const key = `${verb} ${table}`
      byTable[key] = (byTable[key] || 0) + 1
    }
  }

  pgConnection.on("query", onQuery)
  const start = performance.now()
  try {
    const result = await fn()
    const durationMs = Math.round((performance.now() - start) * 100) / 100
    return {
      result,
      stats: {
        total: queries.length,
        byVerb,
        byTable,
        queries,
        durationMs,
      },
    }
  } finally {
    pgConnection.off("query", onQuery)
  }
}

medusaIntegrationTestRunner({
  env: {},
  testSuite: ({ dbConnection, getContainer, api }) => {
    let appContainer: any
    let pgConnection: any
    let storeHeaders: any
    let storeHeadersWithCustomer: any
    let region: any
    let salesChannel: any
    let product: any
    let shippingOption: any
    let shippingOption2: any

    beforeAll(async () => {
      appContainer = getContainer()
      pgConnection = appContainer.resolve(
        ContainerRegistrationKeys.PG_CONNECTION
      )

      await createAdminUser(dbConnection, adminHeaders, appContainer)
      const publishableKey = await generatePublishableKey(appContainer)
      storeHeaders = generateStoreHeaders({ publishableKey })

      const customerResult = await createAuthenticatedCustomer(
        api,
        storeHeaders,
        {
          first_name: "tony",
          last_name: "stark",
          email: "tony@stark-industries.com",
        }
      )

      storeHeadersWithCustomer = {
        headers: {
          ...storeHeaders.headers,
          authorization: `Bearer ${customerResult.jwt}`,
        },
      }
    })

    beforeEach(async () => {
      await setupTaxStructure(appContainer.resolve("tax"))

      salesChannel = (
        await api.post(
          "/admin/sales-channels",
          { name: "Webshop", description: "Webshop" },
          adminHeaders
        )
      ).data.sales_channel

      region = (
        await api.post(
          "/admin/regions",
          {
            name: "US",
            currency_code: "usd",
            countries: ["us"],
            automatic_taxes: true,
          },
          adminHeaders
        )
      ).data.region

      const stockLocation = (
        await api.post(
          "/admin/stock-locations",
          { name: "US Warehouse" },
          adminHeaders
        )
      ).data.stock_location

      await api.post(
        `/admin/stock-locations/${stockLocation.id}/sales-channels`,
        { add: [salesChannel.id] },
        adminHeaders
      )

      const shippingProfile = (
        await api.post(
          "/admin/shipping-profiles",
          { name: `default-${stockLocation.id}`, type: "default" },
          adminHeaders
        )
      ).data.shipping_profile

      const fulfillmentSets = (
        await api.post(
          `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
          { name: `fs-${shippingProfile.id}`, type: "shipping" },
          adminHeaders
        )
      ).data.stock_location.fulfillment_sets

      const fulfillmentSet = (
        await api.post(
          `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
          {
            name: `sz-${shippingProfile.id}`,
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

      shippingOption = (
        await api.post(
          "/admin/shipping-options",
          {
            name: "Standard Shipping",
            service_zone_id: fulfillmentSet.service_zones[0].id,
            shipping_profile_id: shippingProfile.id,
            provider_id: "manual_test-provider",
            price_type: "flat",
            type: {
              label: "Standard",
              description: "Standard shipping",
              code: "standard",
            },
            prices: [{ currency_code: "usd", amount: 1000 }],
            rules: [
              { attribute: "enabled_in_store", value: "true", operator: "eq" },
              { attribute: "is_return", value: "false", operator: "eq" },
            ],
          },
          adminHeaders
        )
      ).data.shipping_option

      shippingOption2 = (
        await api.post(
          "/admin/shipping-options",
          {
            name: "Express Shipping",
            service_zone_id: fulfillmentSet.service_zones[0].id,
            shipping_profile_id: shippingProfile.id,
            provider_id: "manual_test-provider",
            price_type: "flat",
            type: {
              label: "Express",
              description: "Express shipping",
              code: "express",
            },
            prices: [{ currency_code: "usd", amount: 2500 }],
            rules: [
              { attribute: "enabled_in_store", value: "true", operator: "eq" },
              { attribute: "is_return", value: "false", operator: "eq" },
            ],
          },
          adminHeaders
        )
      ).data.shipping_option

      product = (
        await api.post(
          "/admin/products",
          {
            ...medusaTshirtProduct,
            shipping_profile_id: shippingProfile.id,
            status: ProductStatus.PUBLISHED,
            sales_channels: [{ id: salesChannel.id }],
            variants: [
              {
                title: "Small",
                sku: `sku-${Date.now()}`,
                manage_inventory: false,
                options: { Size: "S", Color: "Black" },
                prices: [{ currency_code: "usd", amount: 2000 }],
              },
            ],
          },
          adminHeaders
        )
      ).data.product
    })

    describe("POST /store/carts/:id/shipping-methods query profile", () => {
      it("measures baseline checkout flow (cart with items + address, no promos, no payment collection)", async () => {
        const cart = (
          await api.post(
            "/store/carts",
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [{ variant_id: product.variants[0].id, quantity: 2 }],
            },
            storeHeadersWithCustomer
          )
        ).data.cart

        const { result: response, stats } = await measureQueries(
          pgConnection,
          () =>
            api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeadersWithCustomer
            )
        )

        expect(response.status).toEqual(200)
        expect(stats.total).toBeLessThanOrEqual(135)
        expect(response.data.cart.shipping_methods).toHaveLength(1)
        expect(response.data.cart.shipping_methods[0]).toEqual(
          expect.objectContaining({
            shipping_option_id: shippingOption.id,
            amount: 1000,
          })
        )
        expect(response.data.cart.shipping_subtotal).toEqual(1000)
        expect(response.data.cart.item_subtotal).toEqual(4000)
      })

      it("measures replacing an existing shipping method", async () => {
        const cart = (
          await api.post(
            "/store/carts",
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            },
            storeHeadersWithCustomer
          )
        ).data.cart

        await api.post(
          `/store/carts/${cart.id}/shipping-methods`,
          { option_id: shippingOption.id },
          storeHeadersWithCustomer
        )

        const { result: response, stats } = await measureQueries(
          pgConnection,
          () =>
            api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption2.id },
              storeHeadersWithCustomer
            )
        )

        expect(response.status).toEqual(200)
        expect(stats.total).toBeLessThanOrEqual(145)
        expect(response.data.cart.shipping_methods).toHaveLength(1)
        expect(response.data.cart.shipping_methods[0]).toEqual(
          expect.objectContaining({
            shipping_option_id: shippingOption2.id,
            amount: 2500,
          })
        )
      })

      it("measures adding shipping method with a shipping promotion applied", async () => {
        await api.post(
          "/admin/promotions",
          {
            code: "FREESHIP",
            type: PromotionType.STANDARD,
            status: PromotionStatus.ACTIVE,
            is_automatic: true,
            application_method: {
              type: "percentage",
              target_type: "shipping_methods",
              allocation: "each",
              value: 100,
              max_quantity: 1,
            },
          },
          adminHeaders
        )

        const cart = (
          await api.post(
            "/store/carts",
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              promo_codes: ["FREESHIP"],
            },
            storeHeadersWithCustomer
          )
        ).data.cart

        const { result: response, stats } = await measureQueries(
          pgConnection,
          () =>
            api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeadersWithCustomer
            )
        )

        expect(response.status).toEqual(200)
        expect(stats.total).toBeLessThanOrEqual(150)
        expect(response.data.cart.shipping_methods).toHaveLength(1)
        expect(response.data.cart.shipping_methods[0].adjustments).toHaveLength(
          1
        )
        expect(response.data.cart.shipping_total).toEqual(0)
      })

      it("measures adding shipping method when payment collection exists", async () => {
        const cart = (
          await api.post(
            "/store/carts",
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            },
            storeHeadersWithCustomer
          )
        ).data.cart

        await api.post(
          "/store/payment-collections",
          { cart_id: cart.id },
          storeHeadersWithCustomer
        )

        const { result: response, stats } = await measureQueries(
          pgConnection,
          () =>
            api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeadersWithCustomer
            )
        )

        expect(response.status).toEqual(200)
        expect(stats.total).toBeLessThanOrEqual(160)
        expect(response.data.cart.shipping_methods).toHaveLength(1)
        expect(response.data.cart.payment_collection.amount).toEqual(
          response.data.cart.total
        )
      })
    })
  },
})
