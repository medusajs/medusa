import {
  addToCartWorkflow,
  createCartCreditLinesWorkflow,
  refreshCartItemsWorkflow,
  updateCartsStep,
  updateCartPromotionsWorkflow,
  createProductsWorkflow,
} from "@medusajs/core-flows"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  PaymentSessionStatus,
  PriceListStatus,
  PriceListType,
  ProductStatus,
  PromotionActions,
  PromotionRuleOperator,
  PromotionStatus,
  PromotionType,
} from "@medusajs/utils"
import { setTimeout } from "timers/promises"
import {
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { setupTaxStructure } from "../../../../modules/__tests__/fixtures"
import { createAuthenticatedCustomer } from "../../../../modules/helpers/create-authenticated-customer"
import { medusaTshirtProduct } from "../../../__fixtures__/product"
import {
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

jest.setTimeout(100000)

const env = {}
const adminHeaders = { headers: { "x-medusa-access-token": "test_token" } }

const shippingAddressData = {
  address_1: "test address 1",
  address_2: "test address 2",
  city: "SF",
  country_code: "US",
  province: "CA",
  postal_code: "94016",
}

medusaIntegrationTestRunner({
  env,
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let appContainer

    beforeAll(async () => {
      appContainer = getContainer()
    })

    // The hook is registered once for the suite; a test opts in by setting this
    // handler, which receives the cart as the registered handler retrieved it.
    let afterPromotionsAppliedHandler:
      ((input: any, context: any) => Promise<void> | void) | undefined

    refreshCartItemsWorkflow.hooks.afterPromotionsApplied(
      async ({ cart_id }, context) => {
        if (!afterPromotionsAppliedHandler) {
          return
        }

        const query = context.container.resolve(ContainerRegistrationKeys.QUERY)
        const {
          data: [cart],
        } = await query.graph({
          entity: "cart",
          fields: [
            "id",
            "customer.id",
            "items.*",
            "items.adjustments.*",
            "items.tax_lines.*",
          ],
          filters: { id: cart_id },
        })

        await afterPromotionsAppliedHandler({ cart }, context)
      }
    )

    describe("Store Carts API", () => {
      let storeHeaders
      let storeHeadersWithCustomer
      let region
      let noAutomaticRegion
      let product
      let salesChannel
      let cart
      let customer
      let promotion
      let shippingProfile
      let taxSeedData

      beforeAll(async () => {
        await createAdminUser(dbConnection, adminHeaders, appContainer)
        const publishableKey = await generatePublishableKey(appContainer)
        storeHeaders = generateStoreHeaders({ publishableKey })

        const result = await createAuthenticatedCustomer(api, storeHeaders, {
          first_name: "tony",
          last_name: "stark",
          email: "tony@stark-industries.com",
        })

        customer = result.customer
        storeHeadersWithCustomer = {
          headers: {
            ...storeHeaders.headers,
            authorization: `Bearer ${result.jwt}`,
          },
        }

        shippingProfile = (
          await api.post(
            `/admin/shipping-profiles`,
            { name: "default", type: "default" },
            adminHeaders
          )
        ).data.shipping_profile

        taxSeedData = await setupTaxStructure(appContainer.resolve(Modules.TAX))

        region = (
          await api.post(
            "/admin/regions",
            {
              payment_providers: ["pp_system_default"],
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
            adminHeaders
          )
        ).data.region

        noAutomaticRegion = (
          await api.post(
            "/admin/regions",
            {
              payment_providers: ["pp_system_default"],
              name: "EUR",
              currency_code: "eur",
              automatic_taxes: false,
            },
            adminHeaders
          )
        ).data.region

        product = (
          await api.post(
            "/admin/products",
            { ...medusaTshirtProduct, shipping_profile_id: shippingProfile.id },
            adminHeaders
          )
        ).data.product

        salesChannel = (
          await api.post(
            "/admin/sales-channels",
            { name: "Webshop", description: "channel" },
            adminHeaders
          )
        ).data.sales_channel

        await api.post(
          "/admin/price-preferences",
          {
            attribute: "currency_code",
            value: "usd",
            is_tax_inclusive: true,
          },
          adminHeaders
        )

        promotion = (
          await api.post(
            `/admin/promotions`,
            {
              code: "PROMOTION_APPLIED",
              type: PromotionType.STANDARD,
              status: PromotionStatus.ACTIVE,
              application_method: {
                type: "fixed",
                target_type: "items",
                allocation: "each",
                value: 100,
                max_quantity: 1,
                currency_code: "usd",
                target_rules: [
                  {
                    attribute: "items.product_id",
                    operator: "in",
                    values: [product.id],
                  },
                ],
              },
            },
            adminHeaders
          )
        ).data.promotion

        await dbUtils.snapshot()
      })

      describe("GET /store/carts/[id]", () => {
        it("should return 404 when trying to fetch a cart that does not exist", async () => {
          const response = await api
            .get(`/store/carts/fake`, storeHeadersWithCustomer)
            .catch((e) => e)

          expect(response.response.status).toEqual(404)
        })
      })

      describe("POST /store/carts", () => {
        it("should successfully create a cart", async () => {
          const response = await api.post(
            `/store/carts`,
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            },
            storeHeadersWithCustomer
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  compare_at_unit_price: null,
                  is_tax_inclusive: true,
                  quantity: 1,
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                  adjustments: [],
                }),
              ]),
            })
          )
        })

        it("should not expose the details of a guest customer matched by email", async () => {
          await api.post(
            "/admin/customers",
            {
              email: "guest@example.com",
              first_name: "Guest",
              last_name: "Customer",
              phone: "+10000000000",
              company_name: "Guest Company",
              metadata: { note: "internal" },
            },
            adminHeaders
          )

          const response = await api
            .post(
              `/store/carts?fields=*customer`,
              { region_id: region.id, email: "guest@example.com" },
              storeHeaders
            )
            .catch((e) => e.response)

          const customer = response.data.cart?.customer ?? {}
          expect(customer.first_name).toBeUndefined()
          expect(customer.last_name).toBeUndefined()
          expect(customer.phone).toBeUndefined()
          expect(customer.company_name).toBeUndefined()
          expect(customer.metadata).toBeUndefined()

          const explicitFields = await api
            .post(
              `/store/carts?fields=+customer.first_name,+customer.metadata`,
              { region_id: region.id, email: "guest@example.com" },
              storeHeaders
            )
            .catch((e) => e.response)

          const explicitCustomer = explicitFields.data.cart?.customer ?? {}
          expect(explicitCustomer.first_name).toBeUndefined()
          expect(explicitCustomer.metadata).toBeUndefined()
        })

        it("should throw when the shipping address country is not within the region", async () => {
          const response = await api
            .post(
              `/store/carts`,
              {
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: {
                  ...shippingAddressData,
                  country_code: "dk",
                },
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
            .catch((e) => e.response)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `Country with code dk is not within region ${region.name}`
          )
        })

        it("should copy addresses passed by id instead of sharing them", async () => {
          const createCart = async (data) =>
            (
              await api.post(
                `/store/carts`,
                {
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  ...data,
                },
                storeHeaders
              )
            ).data.cart

          const otherCart = await createCart({
            shipping_address: { ...shippingAddressData, country_code: "us" },
          })
          const addressId = otherCart.shipping_address.id

          const newCart = await createCart({
            shipping_address: addressId,
            billing_address: addressId,
          })

          expect(newCart.shipping_address).toEqual(
            expect.objectContaining({
              ...shippingAddressData,
              country_code: "us",
            })
          )
          expect(
            new Set([
              addressId,
              newCart.shipping_address.id,
              newCart.billing_address.id,
            ]).size
          ).toEqual(3)

          await api.post(
            `/store/carts/${otherCart.id}`,
            { shipping_address: { id: addressId, province: "NY" } },
            storeHeaders
          )

          const cartAfter = (
            await api.get(`/store/carts/${newCart.id}`, storeHeaders)
          ).data.cart

          expect(cartAfter.shipping_address.province).toEqual("CA")
        })

        it("should throw when an address passed by id isn't within the region or doesn't exist", async () => {
          const otherCart = (
            await api.post(
              `/store/carts`,
              {
                sales_channel_id: salesChannel.id,
                region_id: noAutomaticRegion.id,
                shipping_address: { country_code: "dk" },
              },
              storeHeaders
            )
          ).data.cart

          const createWithAddress = (shipping_address) =>
            api
              .post(
                `/store/carts`,
                {
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address,
                },
                storeHeaders
              )
              .catch((e) => e.response)

          const outsideRegion = await createWithAddress(
            otherCart.shipping_address.id
          )
          expect(outsideRegion.status).toEqual(400)
          expect(outsideRegion.data.message).toEqual(
            `Country with code dk is not within region ${region.name}`
          )

          const missing = await createWithAddress("caaddr_missing")
          expect(missing.status).toEqual(404)
        })

        it("should reject a currency_code that does not match the region's currency", async () => {
          const multiCurrencyProduct = (
            await api.post(
              `/admin/products`,
              {
                title: "Multi-currency product",
                status: ProductStatus.PUBLISHED,
                shipping_profile_id: shippingProfile.id,
                options: [{ title: "Size", values: ["S"] }],
                variants: [
                  {
                    title: "S",
                    sku: "MULTI-CURRENCY-S",
                    options: { Size: "S" },
                    manage_inventory: false,
                    prices: [
                      { amount: 1500, currency_code: "usd" },
                      { amount: 1000, currency_code: "eur" },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          const response = await api
            .post(
              `/store/carts`,
              {
                currency_code: "eur",
                sales_channel_id: salesChannel.id,
                region_id: region.id, // US region -> usd
                items: [
                  {
                    variant_id: multiCurrencyProduct.variants[0].id,
                    quantity: 1,
                  },
                ],
              },
              storeHeaders
            )
            .catch((e) => e)

          expect(response.response.status).toEqual(400)
          expect(response.response.data.message).toContain(
            "does not match the region's currency code"
          )
        })

        it("should successfully create a cart with a line item with quantity and calculate prices based on the correct quantity", async () => {
          const productData = {
            title: "Medusa T-Shirt based quantity",
            handle: "t-shirt-with-quantity-prices",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "Size",
                values: ["S"],
              },
            ],
            variants: [
              {
                title: "S",
                sku: "SHIRT-S-BLACK-w-quantity-prices",
                options: {
                  Size: "S",
                },
                manage_inventory: false,
                prices: [
                  {
                    amount: 1500,
                    currency_code: "usd",
                    min_quantity: 1,
                    max_quantity: 4,
                  },
                  {
                    amount: 1000,
                    currency_code: "usd",
                    min_quantity: 5,
                    max_quantity: 10,
                  },
                ],
              },
            ],
          }

          const newProduct = await api.post(
            `/admin/products`,
            productData,
            adminHeaders
          )

          const variantId = newProduct.data.product.variants[0].id

          const newCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: variantId, quantity: 6 }],
              },
              storeHeaders
            )
          ).data.cart

          expect(newCart).toEqual(
            expect.objectContaining({
              item_subtotal: 5714.285714285715,
              item_tax_total: 285.7142857142857,
              item_total: 6000,
              items: [
                expect.objectContaining({
                  quantity: 6,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1000,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              original_item_subtotal: 5714.285714285715,
              original_item_tax_total: 285.7142857142857,
              original_item_total: 6000,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 285.7142857142857,
              original_total: 6000,
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 5714.285714285715,
              tax_total: 285.7142857142857,
              total: 6000,
            })
          )
        })

        it("should successfully create a cart with a line items for the same variant with different quantities and calculate prices based on the correct quantity", async () => {
          const productData = {
            title: "Medusa T-Shirt based quantity",
            handle: "t-shirt-with-quantity-prices",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "Size",
                values: ["S"],
              },
            ],
            variants: [
              {
                title: "S",
                sku: "SHIRT-S-BLACK-w-quantity-prices",
                options: {
                  Size: "S",
                },
                manage_inventory: false,
                prices: [
                  {
                    amount: 1500,
                    currency_code: "usd",
                    min_quantity: 1,
                    max_quantity: 4,
                  },
                  {
                    amount: 1000,
                    currency_code: "usd",
                    min_quantity: 5,
                    max_quantity: 10,
                  },
                ],
              },
            ],
          }

          const newProduct = await api.post(
            `/admin/products`,
            productData,
            adminHeaders
          )

          const variantId = newProduct.data.product.variants[0].id

          const newCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: variantId, quantity: 6 }],
              },
              storeHeaders
            )
          ).data.cart

          expect(newCart).toEqual(
            expect.objectContaining({
              item_subtotal: 5714.285714285715,
              item_tax_total: 285.7142857142857,
              item_total: 6000,
              items: [
                expect.objectContaining({
                  quantity: 6,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1000,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              original_item_subtotal: 5714.285714285715,
              original_item_tax_total: 285.7142857142857,
              original_item_total: 6000,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 285.7142857142857,
              original_total: 6000,
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 5714.285714285715,
              tax_total: 285.7142857142857,
              total: 6000,
            })
          )

          const updatedCart = (
            await api.post(
              `/store/carts/${newCart.id}/line-items`,
              {
                variant_id: variantId,
                quantity: 1,
                metadata: { custom: true },
              },
              storeHeaders
            )
          ).data.cart

          expect(updatedCart).toEqual(
            expect.objectContaining({
              item_subtotal: 7142.857142857143,
              item_tax_total: 357.14285714285717,
              item_total: 7500,
              items: expect.arrayContaining([
                expect.objectContaining({
                  quantity: 6,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1000,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
                expect.objectContaining({
                  quantity: 1,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1500,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ]),
              original_item_subtotal: 7142.857142857143,
              original_item_tax_total: 357.14285714285717,
              original_item_total: 7500,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 357.14285714285717,
              original_total: 7500,
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 7142.857142857143,
              tax_total: 357.14285714285717,
              total: 7500,
            })
          )
        })

        describe("with sale price lists", () => {
          let priceList

          beforeEach(async () => {
            priceList = (
              await api.post(
                `/admin/price-lists`,
                {
                  title: "test price list",
                  description: "test",
                  status: PriceListStatus.ACTIVE,
                  type: PriceListType.SALE,
                  prices: [
                    {
                      amount: 350,
                      currency_code: "usd",
                      variant_id: product.variants[0].id,
                    },
                  ],
                },
                adminHeaders
              )
            ).data.price_list
          })

          it("should successfully create cart with price from price list", async () => {
            const response = await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 350,
                    compare_at_unit_price: 1500,
                    is_tax_inclusive: true,
                    quantity: 1,
                    tax_lines: [
                      expect.objectContaining({
                        description: "CA Default Rate",
                        code: "CADEFAULT",
                        rate: 5,
                        provider_id: "system",
                      }),
                    ],
                    adjustments: [],
                  }),
                ]),
              })
            )
          })
        })

        describe("with customer group price lists", () => {
          beforeEach(async () => {
            const customerGroup = (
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
                title: "group price list",
                description: "test",
                status: PriceListStatus.ACTIVE,
                type: PriceListType.SALE,
                prices: [
                  {
                    amount: 200,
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
          })

          it("should apply customer group prices when an authenticated customer creates a cart", async () => {
            const response = await api.post(
              `/store/carts`,
              {
                email: customer.email,
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeadersWithCustomer
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                customer_id: customer.id,
                items: [expect.objectContaining({ unit_price: 200 })],
              })
            )
          })

          it("should not resolve a registered customer from the email when creating a cart without authentication", async () => {
            const response = await api.post(
              `/store/carts`,
              {
                email: customer.email,
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.customer_id).not.toEqual(customer.id)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                email: customer.email,
                customer: expect.objectContaining({
                  email: customer.email,
                  groups: [],
                }),
                items: [expect.objectContaining({ unit_price: 1500 })],
              })
            )
          })

          it("should not resolve a registered customer from the email when updating a cart without authentication", async () => {
            const created = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                },
                storeHeaders
              )
            ).data.cart

            const response = await api.post(
              `/store/carts/${created.id}`,
              { email: customer.email },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.customer_id).not.toEqual(customer.id)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                email: customer.email,
                customer: expect.objectContaining({
                  email: customer.email,
                  groups: [],
                }),
                items: [expect.objectContaining({ unit_price: 1500 })],
              })
            )
          })
        })
      })

      describe("POST /store/carts/:id/line-items", () => {
        let shippingOption
        let shippingOptionExpensive
        let stockLocation

        beforeEach(async () => {
          stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "test location" },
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
              `/admin/shipping-profiles`,
              { name: `test-${stockLocation.id}`, type: "default" },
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
                geo_zones: [
                  { type: "country", country_code: "it" },
                  { type: "country", country_code: "us" },
                ],
              },
              adminHeaders
            )
          ).data.fulfillment_set

          await api.post(
            `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
            { add: ["manual_test-provider"] },
            adminHeaders
          )

          const shippingOptionPayload = {
            name: `Shipping`,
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
              { currency_code: "usd", amount: 1000 },
              {
                currency_code: "usd",
                amount: 0,
                rules: [
                  {
                    attribute: "item_total",
                    operator: "gt",
                    value: 5000,
                  },
                ],
              },
            ],
            rules: [
              {
                attribute: "enabled_in_store",
                value: "true",
                operator: "eq",
              },
              {
                attribute: "is_return",
                value: "false",
                operator: "eq",
              },
            ],
          }

          shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              shippingOptionPayload,
              adminHeaders
            )
          ).data.shipping_option

          shippingOptionExpensive = (
            await api.post(
              `/admin/shipping-options`,
              {
                ...shippingOptionPayload,
                prices: [
                  { currency_code: "usd", amount: 10000 },
                  {
                    currency_code: "usd",
                    amount: 5000,
                    rules: [
                      {
                        attribute: "item_total",
                        operator: "gt",
                        value: 5000,
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                promo_codes: [promotion.code],
              },
              storeHeaders
            )
          ).data.cart
        })

        it("should add item to cart", async () => {
          const response = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  compare_at_unit_price: null,
                  is_tax_inclusive: true,
                  quantity: 2,
                  tax_lines: expect.arrayContaining([
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ]),
                  adjustments: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.any(String),
                      code: "PROMOTION_APPLIED",
                      promotion_id: promotion.id,
                      amount: 100,
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("should return a 400 instead of a 500 when adding a variant with no price", async () => {
          const productData = {
            title: "Medusa T-Shirt with no price",
            handle: "t-shirt-with-no-price",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "Size",
                values: ["S"],
              },
            ],
            variants: [
              {
                title: "S",
                sku: "SHIRT-S-BLACK-NO-PRICE",
                options: {
                  Size: "S",
                },
                manage_inventory: false,
              },
            ],
          }

          const {
            result: [newProduct],
          } = await createProductsWorkflow(appContainer).run({
            input: {
              products: [productData],
            },
          })

          const variantId = newProduct.variants[0].id

          const error = await api
            .post(
              `/store/carts/${cart.id}/line-items`,
              {
                variant_id: variantId,
                quantity: 1,
              },
              storeHeaders
            )
            .catch((e) => e)

          expect(error.response.status).toEqual(400)
          expect(error.response.data.message).toEqual(
            `Variants with IDs ${variantId} do not have a price`
          )
        })

        it("should add item to cart and calculate prices based on item quantity", async () => {
          const productData = {
            title: "Medusa T-Shirt based quantity",
            handle: "t-shirt-with-quantity-prices",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "Size",
                values: ["S"],
              },
            ],
            variants: [
              {
                title: "S",
                sku: "SHIRT-S-BLACK-w-quantity-prices",
                options: {
                  Size: "S",
                },
                manage_inventory: false,
                prices: [
                  {
                    amount: 1500,
                    currency_code: "usd",
                    min_quantity: 1,
                    max_quantity: 4,
                  },
                  {
                    amount: 1000,
                    currency_code: "usd",
                    min_quantity: 5,
                    max_quantity: 10,
                  },
                ],
              },
            ],
          }

          const newProduct = await api.post(
            `/admin/products`,
            productData,
            adminHeaders
          )

          const variantId = newProduct.data.product.variants[0].id

          const newCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
              },
              storeHeaders
            )
          ).data.cart

          /**
           * Add item to cart with quantity 1
           * in order to have the price calculated based on the price rule
           * with min_quantity 1 and max_quantity 4
           */

          let response = await api.post(
            `/store/carts/${newCart.id}/line-items`,
            {
              variant_id: variantId,
              quantity: 1,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              billing_address: null,
              completed_at: null,
              created_at: expect.any(String),
              credit_line_subtotal: 0,
              credit_line_tax_total: 0,
              credit_line_total: 0,
              credit_lines: [],
              currency_code: "usd",
              customer_id: null,
              discount_subtotal: 0,
              discount_tax_total: 0,
              discount_total: 0,
              email: null,
              id: newCart.id,
              item_subtotal: 1428.5714285714287,
              item_tax_total: 71.42857142857143,
              item_total: 1500,
              items: [
                expect.objectContaining({
                  compare_at_unit_price: null,
                  created_at: expect.any(String),
                  id: expect.any(String),
                  is_tax_inclusive: true,
                  metadata: {},
                  product: expect.objectContaining({
                    categories: [],
                    collection_id: null,
                    id: expect.any(String),
                    tags: [],
                    type_id: null,
                  }),
                  product_collection: null,
                  product_description: null,
                  product_handle: "t-shirt-with-quantity-prices",
                  product_id: expect.any(String),
                  product_subtitle: null,
                  product_title: "Medusa T-Shirt based quantity",
                  product_type: null,
                  product_type_id: null,
                  quantity: 1,
                  requires_shipping: false,
                  tax_lines: [
                    {
                      code: "CADEFAULT",
                      data: null,
                      description: "CA Default Rate",
                      id: expect.any(String),
                      metadata: null,
                      provider_id: "system",
                      rate: 5,
                    },
                  ],
                  thumbnail: null,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1500,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              metadata: null,
              original_item_subtotal: 1428.5714285714287,
              original_item_tax_total: 71.42857142857143,
              original_item_total: 1500,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 71.42857142857143,
              original_total: 1500,
              region: expect.objectContaining({
                automatic_taxes: true,
                countries: expect.any(Array),
                currency_code: "usd",
                id: expect.any(String),
                name: "US",
              }),
              region_id: expect.any(String),
              sales_channel_id: expect.any(String),
              shipping_address: expect.objectContaining({
                address_1: "test address 1",
                address_2: "test address 2",
                city: "SF",
                company: null,
                country_code: "US",
                first_name: null,
                id: expect.any(String),
                last_name: null,
                phone: null,
                postal_code: "94016",
                province: "CA",
              }),
              shipping_address_id: expect.any(String),
              shipping_methods: [],
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 1428.5714285714287,
              tax_total: 71.42857142857143,
              total: 1500,
              updated_at: expect.any(String),
            })
          )

          /**
           * Add item to cart with quantity 5
           * in order to have the price calculated based on the price rule
           * with min_quantity 5 and max_quantity 10
           */

          response = await api.post(
            `/store/carts/${newCart.id}/line-items`,
            {
              variant_id: variantId,
              quantity: 5,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              billing_address: null,
              completed_at: null,
              created_at: expect.any(String),
              credit_line_subtotal: 0,
              credit_line_tax_total: 0,
              credit_line_total: 0,
              credit_lines: [],
              currency_code: "usd",
              customer_id: null,
              discount_subtotal: 0,
              discount_tax_total: 0,
              discount_total: 0,
              email: null,
              id: newCart.id,
              item_subtotal: 5714.285714285715,
              item_tax_total: 285.7142857142857,
              item_total: 6000,
              items: [
                expect.objectContaining({
                  adjustments: [],
                  compare_at_unit_price: null,
                  created_at: expect.any(String),
                  id: expect.any(String),
                  is_tax_inclusive: true,
                  metadata: {},
                  product: {
                    categories: [],
                    collection_id: null,
                    id: expect.any(String),
                    tags: [],
                    type_id: null,
                  },
                  product_collection: null,
                  product_description: null,
                  product_handle: "t-shirt-with-quantity-prices",
                  product_id: expect.any(String),
                  product_subtitle: null,
                  product_title: "Medusa T-Shirt based quantity",
                  product_type: null,
                  product_type_id: null,
                  quantity: 6,
                  requires_shipping: false,
                  tax_lines: [
                    {
                      code: "CADEFAULT",
                      data: null,
                      description: "CA Default Rate",
                      id: expect.any(String),
                      metadata: null,
                      provider_id: "system",
                      rate: 5,
                    },
                  ],
                  thumbnail: null,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1000,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              metadata: null,
              original_item_subtotal: 5714.285714285715,
              original_item_tax_total: 285.7142857142857,
              original_item_total: 6000,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 285.7142857142857,
              original_total: 6000,
              promotions: [],
              region: {
                automatic_taxes: true,
                countries: expect.any(Array),
                currency_code: "usd",
                id: expect.any(String),
                name: "US",
              },
              region_id: expect.any(String),
              sales_channel_id: expect.any(String),
              shipping_address: {
                address_1: "test address 1",
                address_2: "test address 2",
                city: "SF",
                company: null,
                country_code: "US",
                first_name: null,
                id: expect.any(String),
                last_name: null,
                phone: null,
                postal_code: "94016",
                province: "CA",
              },
              shipping_address_id: expect.any(String),
              shipping_methods: [],
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 5714.285714285715,
              tax_total: 285.7142857142857,
              total: 6000,
              updated_at: expect.any(String),
            })
          )
        })

        it("should update a cart line item quantity and calculate prices based the new item quantity", async () => {
          const productData = {
            title: "Medusa T-Shirt based quantity",
            handle: "t-shirt-with-quantity-prices",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "Size",
                values: ["S"],
              },
            ],
            variants: [
              {
                title: "S",
                sku: "SHIRT-S-BLACK-w-quantity-prices",
                options: {
                  Size: "S",
                },
                manage_inventory: false,
                prices: [
                  {
                    amount: 1500,
                    currency_code: "usd",
                    min_quantity: 1,
                    max_quantity: 4,
                  },
                  {
                    amount: 1000,
                    currency_code: "usd",
                    min_quantity: 5,
                    max_quantity: 10,
                  },
                ],
              },
            ],
          }

          const newProduct = await api.post(
            `/admin/products`,
            productData,
            adminHeaders
          )

          const variantId = newProduct.data.product.variants[0].id

          const newCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
              },
              storeHeaders
            )
          ).data.cart

          /**
           * Add item to cart with quantity 1
           * in order to have the price calculated based on the price rule
           * with min_quantity 1 and max_quantity 4
           */

          let response = await api.post(
            `/store/carts/${newCart.id}/line-items`,
            {
              variant_id: variantId,
              quantity: 1,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              item_subtotal: 1428.5714285714287,
              item_tax_total: 71.42857142857143,
              item_total: 1500,
              items: [
                expect.objectContaining({
                  quantity: 1,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1500,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              original_item_subtotal: 1428.5714285714287,
              original_item_tax_total: 71.42857142857143,
              original_item_total: 1500,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 71.42857142857143,
              original_total: 1500,
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 1428.5714285714287,
              tax_total: 71.42857142857143,
              total: 1500,
            })
          )

          /**
           * update item quantity to 5
           * in order to have the price calculated based on the price rule
           * with min_quantity 5 and max_quantity 10
           */

          const itemId = response.data.cart.items[0].id
          response = await api
            .post(
              `/store/carts/${newCart.id}/line-items/${itemId}`,
              {
                quantity: 6,
              },
              storeHeaders
            )
            .catch((e) => {
              console.log(e.response.data)
              throw e
            })

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              item_subtotal: 5714.285714285715,
              item_tax_total: 285.7142857142857,
              item_total: 6000,
              items: [
                expect.objectContaining({
                  quantity: 6,
                  title: "Medusa T-Shirt based quantity",
                  unit_price: 1000,
                  updated_at: expect.any(String),
                  variant_barcode: null,
                  variant_id: expect.any(String),
                  variant_sku: "SHIRT-S-BLACK-w-quantity-prices",
                  variant_title: "S",
                }),
              ],
              original_item_subtotal: 5714.285714285715,
              original_item_tax_total: 285.7142857142857,
              original_item_total: 6000,
              original_shipping_subtotal: 0,
              original_shipping_tax_total: 0,
              original_shipping_total: 0,
              original_tax_total: 285.7142857142857,
              original_total: 6000,
              shipping_subtotal: 0,
              shipping_tax_total: 0,
              shipping_total: 0,
              subtotal: 5714.285714285715,
              tax_total: 285.7142857142857,
              total: 6000,
            })
          )
        })

        it("should remove promotions when promotion is no longer in active state", async () => {
          const responseBeforePromotionUpdate = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          expect(responseBeforePromotionUpdate.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  adjustments: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.any(String),
                      code: "PROMOTION_APPLIED",
                      promotion_id: promotion.id,
                      amount: 100,
                    }),
                  ]),
                }),
              ]),
            })
          )

          await api.post(
            `/admin/promotions/${promotion.id}`,
            { status: PromotionStatus.INACTIVE },
            adminHeaders
          )

          const responseAfterPromotionUpdate = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          expect(responseAfterPromotionUpdate.status).toEqual(200)
          expect(responseAfterPromotionUpdate.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  adjustments: [],
                }),
                expect.objectContaining({
                  adjustments: [],
                }),
              ]),
            })
          )
        })

        describe("with custom shipping options prices", () => {
          beforeEach(async () => {
            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart
          })

          it("should update shipping method amount when cart totals change", async () => {
            let response = await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )

            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                shipping_methods: expect.arrayContaining([
                  expect.objectContaining({
                    shipping_option_id: shippingOption.id,
                    amount: 1000,
                    is_tax_inclusive: true,
                  }),
                ]),
              })
            )

            response = await api.post(
              `/store/carts/${cart.id}/line-items`,
              {
                variant_id: product.variants[0].id,
                quantity: 100,
              },
              storeHeaders
            )

            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                shipping_methods: expect.arrayContaining([
                  expect.objectContaining({
                    shipping_option_id: shippingOption.id,
                    amount: 0,
                    is_tax_inclusive: true,
                  }),
                ]),
              })
            )
          })

          describe("with a percentage promotion", () => {
            let percentagePromotion
            let returnCartLinesFromPromotionContextHook = false

            beforeAll(() => {
              updateCartPromotionsWorkflow.hooks.setPromotionContext(
                ({ cart }) => {
                  if (!returnCartLinesFromPromotionContextHook) {
                    return
                  }

                  return new StepResponse({
                    items: cart.items.map((item) => ({
                      ...item,
                      on_sale: "true",
                    })),
                    shipping_methods: cart.shipping_methods,
                  })
                },
                () => {}
              )
            })

            afterEach(() => {
              returnCartLinesFromPromotionContextHook = false
            })

            beforeEach(async () => {
              percentagePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "HALF_OFF",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    application_method: {
                      type: "percentage",
                      target_type: "items",
                      allocation: "across",
                      value: 50,
                      currency_code: "usd",
                      target_rules: [
                        {
                          attribute: "items.product_id",
                          operator: "in",
                          values: [product.id],
                        },
                      ],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion
            })

            const createCartWithShippingMethod = async (
              quantity: number,
              promoCodes: string[] = [percentagePromotion.code]
            ) => {
              const newCart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    items: [{ variant_id: product.variants[0].id, quantity }],
                    promo_codes: promoCodes,
                  },
                  storeHeaders
                )
              ).data.cart

              return (
                await api.post(
                  `/store/carts/${newCart.id}/shipping-methods`,
                  { option_id: shippingOption.id },
                  storeHeaders
                )
              ).data.cart
            }

            it("should price shipping on the discounted item total when quantity increases", async () => {
              const cartWithShipping = await createCartWithShippingMethod(5)

              expect(cartWithShipping).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(3750),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 1000,
                    }),
                  ],
                })
              )

              // Stale adjustment would give 9000 - 3750 = 5250, above the free-shipping threshold
              const response = await api.post(
                `/store/carts/${cartWithShipping.id}/line-items/${cartWithShipping.items[0].id}`,
                { quantity: 6 },
                storeHeaders
              )

              expect(response.data.cart).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(4500),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 1000,
                    }),
                  ],
                })
              )
            })

            it("should price shipping on the discounted item total when quantity decreases", async () => {
              const cartWithShipping = await createCartWithShippingMethod(8)

              expect(cartWithShipping).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(6000),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 0,
                    }),
                  ],
                })
              )

              // Stale adjustment would give 10500 - 6000 = 4500, below the free-shipping threshold
              const response = await api.post(
                `/store/carts/${cartWithShipping.id}/line-items/${cartWithShipping.items[0].id}`,
                { quantity: 7 },
                storeHeaders
              )

              expect(response.data.cart).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(5250),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 0,
                    }),
                  ],
                })
              )
            })
            it("should price shipping on the discounted item total when a promotion code is applied", async () => {
              const cartWithShipping = await createCartWithShippingMethod(5, [])

              expect(cartWithShipping).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(7500),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 0,
                    }),
                  ],
                })
              )

              const response = await api.post(
                `/store/carts/${cartWithShipping.id}/promotions`,
                { promo_codes: [percentagePromotion.code] },
                storeHeaders
              )

              expect(response.data.cart).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(3750),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 1000,
                    }),
                  ],
                })
              )
            })

            it("should apply a promotion once when the setPromotionContext hook returns the cart lines and shipping is re-priced", async () => {
              const cartWithShipping = await createCartWithShippingMethod(5, [])

              expect(cartWithShipping.shipping_methods).toEqual([
                expect.objectContaining({ amount: 0 }),
              ])

              returnCartLinesFromPromotionContextHook = true

              const response = await api.post(
                `/store/carts/${cartWithShipping.id}/promotions`,
                { promo_codes: [percentagePromotion.code] },
                storeHeaders
              )

              expect(response.data.cart).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(3750),
                  items: [
                    expect.objectContaining({
                      adjustments: [
                        expect.objectContaining({
                          code: percentagePromotion.code,
                        }),
                      ],
                    }),
                  ],
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 1000,
                    }),
                  ],
                })
              )
            })

            it("should report promotions skipped after shipping is re-priced", async () => {
              const campaign = (
                await api.post(
                  `/admin/campaigns`,
                  {
                    name: "Shipping budget",
                    campaign_identifier: "shipping-budget",
                    budget: {
                      type: "spend",
                      limit: 500,
                      currency_code: "usd",
                    },
                  },
                  adminHeaders
                )
              ).data.campaign

              const freeShippingPromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "FREE_SHIPPING",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    campaign_id: campaign.id,
                    application_method: {
                      type: "percentage",
                      target_type: "shipping_methods",
                      allocation: "each",
                      value: 100,
                      max_quantity: 1,
                      currency_code: "usd",
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              const cartWithShipping = await createCartWithShippingMethod(5, [])

              expect(cartWithShipping.shipping_methods).toEqual([
                expect.objectContaining({ amount: 0 }),
              ])

              // Free shipping costs 0 of the budget until shipping is re-priced to 1000
              const { result } = await updateCartPromotionsWorkflow(
                appContainer
              ).run({
                input: {
                  cart_id: cartWithShipping.id,
                  promo_codes: [
                    percentagePromotion.code,
                    freeShippingPromotion.code,
                  ],
                  action: PromotionActions.ADD,
                },
              })

              expect(result.skipped_promo_codes).toEqual([
                { code: "FREE_SHIPPING", reason: "campaign_budget_exceeded" },
              ])

              const updatedCart = (
                await api.get(
                  `/store/carts/${cartWithShipping.id}`,
                  storeHeaders
                )
              ).data.cart

              expect(updatedCart).toEqual(
                expect.objectContaining({
                  item_total: expect.closeTo(3750),
                  shipping_methods: [
                    expect.objectContaining({
                      shipping_option_id: shippingOption.id,
                      amount: 1000,
                      adjustments: [],
                    }),
                  ],
                })
              )
            })
          })

          it("should remove shipping methods when they are no longer valid for the cart", async () => {
            let response = await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )

            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                shipping_methods: expect.arrayContaining([
                  expect.objectContaining({
                    shipping_option_id: shippingOption.id,
                    amount: 1000,
                    is_tax_inclusive: true,
                  }),
                ]),
              })
            )

            response = await api.post(
              `/store/carts/${cart.id}`,
              { region_id: noAutomaticRegion.id },
              storeHeaders
            )

            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                shipping_methods: expect.arrayContaining([]),
              })
            )
          })

          it("should update payment collection upon changing shipping option", async () => {
            await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )

            await api.post(
              `/store/payment-collections`,
              { cart_id: cart.id },
              storeHeaders
            )

            const cartAfterCollection = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            expect(cartAfterCollection).toEqual(
              expect.objectContaining({
                id: cart.id,
                shipping_methods: expect.arrayContaining([
                  expect.objectContaining({
                    shipping_option_id: shippingOption.id,
                  }),
                ]),
                payment_collection: expect.objectContaining({
                  amount: 2398,
                }),
              })
            )

            await api.post(
              `/store/carts/${cart.id}/line-items`,
              {
                variant_id: product.variants[0].id,
                quantity: 100,
              },
              storeHeaders
            )

            const cartAfterExpensiveShipping = (
              await api.post(
                `/store/carts/${cart.id}/shipping-methods`,
                { option_id: shippingOptionExpensive.id },
                storeHeaders
              )
            ).data.cart

            expect(cartAfterExpensiveShipping).toEqual(
              expect.objectContaining({
                id: cartAfterExpensiveShipping.id,
                shipping_methods: expect.arrayContaining([
                  expect.objectContaining({
                    shipping_option_id: shippingOptionExpensive.id,
                    amount: 5000,
                  }),
                ]),
                payment_collection: expect.objectContaining({
                  amount: 156398,
                }),
              })
            )
          })
        })

        it("should add item to cart with tax lines multiple times", async () => {
          let response = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  compare_at_unit_price: null,
                  is_tax_inclusive: true,
                  title: "Medusa T-Shirt",
                  quantity: 2,
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
              ]),
            })
          )

          response = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[1].id,
              quantity: 1,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  compare_at_unit_price: null,
                  is_tax_inclusive: true,
                  quantity: 2,
                  title: "Medusa T-Shirt",
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
                expect.objectContaining({
                  unit_price: 1500,
                  compare_at_unit_price: null,
                  is_tax_inclusive: true,
                  quantity: 1,
                  title: "Medusa T-Shirt",
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
              ]),
            })
          )
        })

        it("should update the correct line item when multiple items exist for the same variant with different metadata", async () => {
          // Add same variant with different metadata to create two separate line items
          await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
              metadata: { engraving: "Hello" },
            },
            storeHeaders
          )

          let response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Cart should have 2 items: original (qty 1, no metadata) and new (qty 1, with metadata)
          expect(response.data.cart.items).toHaveLength(2)

          // Now add the same variant again with the engraving metadata — should update that specific item
          response = await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 2,
              metadata: { engraving: "Hello" },
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          // Should still be 2 items, not 3
          expect(response.data.cart.items).toHaveLength(2)
          expect(response.data.cart.items).toEqual(
            expect.arrayContaining([
              // Original item without metadata should remain qty 1
              expect.objectContaining({
                variant_id: product.variants[0].id,
                quantity: 1,
              }),
              // Metadata item should be updated to qty 3 (1 + 2)
              expect.objectContaining({
                variant_id: product.variants[0].id,
                quantity: 3,
                metadata: { engraving: "Hello" },
              }),
            ])
          )
        })

        it("should create a new line item when adding same variant with custom price that differs from existing custom price item", async () => {
          const variantId = product.variants[0].id

          // Use the workflow directly to add an item with a custom unit_price
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 999,
                },
              ],
            },
          })

          let response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should have 2 items: original (variant price) + custom price item
          expect(response.data.cart.items).toHaveLength(2)

          // Add another item with the same variant but a different custom price
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 500,
                },
              ],
            },
          })

          response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should now have 3 items: original + custom price 999 + custom price 500
          expect(response.data.cart.items).toHaveLength(3)
          expect(response.data.cart.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 999,
                quantity: 1,
              }),
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 500,
                quantity: 1,
              }),
            ])
          )
        })

        it("should update quantity when adding same variant with matching custom price", async () => {
          const variantId = product.variants[0].id

          // Add an item with a custom unit_price
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 999,
                },
              ],
            },
          })

          let response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          expect(response.data.cart.items).toHaveLength(2)

          // Add same variant with the same custom price — should update quantity
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 2,
                  unit_price: 999,
                },
              ],
            },
          })

          response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should still be 2 items, custom price item quantity updated to 3
          expect(response.data.cart.items).toHaveLength(2)
          expect(response.data.cart.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 999,
                quantity: 3,
              }),
            ])
          )
        })

        it("should create a new line item when adding same variant with same metadata but different custom price", async () => {
          const variantId = product.variants[0].id
          const metadata = { note: "gift" }

          // Add item with custom price and metadata
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 999,
                  metadata,
                },
              ],
            },
          })

          let response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          expect(response.data.cart.items).toHaveLength(2)

          // Add same variant with same metadata but different custom price
          // Should create a new line item, not update the existing one
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 500,
                  metadata,
                },
              ],
            },
          })

          response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should have 3 items: original + custom price 999 + custom price 500
          expect(response.data.cart.items).toHaveLength(3)
          expect(response.data.cart.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 999,
                quantity: 1,
                metadata: { note: "gift" },
              }),
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 500,
                quantity: 1,
                metadata: { note: "gift" },
              }),
            ])
          )
        })

        it("should accumulate quantity when adding same variant with same metadata and same custom price", async () => {
          const variantId = product.variants[0].id
          const metadata = { note: "gift" }

          // Add item with custom price and metadata
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 999,
                  metadata,
                },
              ],
            },
          })

          let response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should have 2 items: original + custom price with metadata
          expect(response.data.cart.items).toHaveLength(2)

          // Add same variant with same metadata and same custom price at the same time
          // Should accumulate quantity on the existing line item, not create a duplicate
          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [
                {
                  variant_id: variantId,
                  quantity: 2,
                  unit_price: 999,
                  metadata,
                },
                {
                  variant_id: variantId,
                  quantity: 1,
                  unit_price: 999,
                  metadata,
                },
              ],
            },
          })

          response = await api.get(`/store/carts/${cart.id}`, storeHeaders)

          // Should still have 2 items, with the custom price item's quantity accumulated
          expect(response.data.cart.items).toHaveLength(2)
          expect(response.data.cart.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                variant_id: variantId,
                unit_price: 999,
                quantity: 4,
                metadata: { note: "gift" },
              }),
            ])
          )
        })

        describe("with sale price lists", () => {
          beforeEach(async () => {
            await api.post(
              `/admin/price-lists`,
              {
                title: "test price list",
                description: "test",
                status: PriceListStatus.ACTIVE,
                type: PriceListType.SALE,
                prices: [
                  {
                    amount: 350,
                    currency_code: "usd",
                    variant_id: product.variants[0].id,
                  },
                ],
              },
              adminHeaders
            )

            const customerGroup = (
              await api.post(
                "/admin/customer-groups",
                { name: "VIP" },
                adminHeaders
              )
            ).data.customer_group

            await api.post(
              `/admin/customer-groups/${customerGroup.id}/customers`,
              {
                add: [customer.id],
              },
              adminHeaders
            )

            await api.post(
              `/admin/price-lists`,
              {
                title: "test price list",
                description: "test",
                status: PriceListStatus.ACTIVE,
                type: PriceListType.SALE,
                prices: [
                  {
                    amount: 200,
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
          })

          it("should add price from price list and set compare_at_unit_price", async () => {
            const response = await api.post(
              `/store/carts/${cart.id}/line-items`,
              {
                variant_id: product.variants[0].id,
                quantity: 1,
              },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 350,
                    compare_at_unit_price: 1500,
                    is_tax_inclusive: true,
                    quantity: 2,
                    tax_lines: expect.arrayContaining([
                      expect.objectContaining({
                        description: "CA Default Rate",
                        code: "CADEFAULT",
                        rate: 5,
                        provider_id: "system",
                      }),
                    ]),
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.any(String),
                        code: "PROMOTION_APPLIED",
                        promotion_id: promotion.id,
                        amount: 100,
                      }),
                    ]),
                  }),
                ]),
              })
            )
          })

          it("should add price from price list associated to a customer group when customer rules match", async () => {
            const transferredCart = (
              await api.post(
                `/store/carts/${cart.id}/customer`,
                {},
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(transferredCart).toEqual(
              expect.objectContaining({
                id: cart.id,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 200,
                    compare_at_unit_price: 1500,
                    is_tax_inclusive: true,
                    quantity: 1,
                  }),
                ]),
              })
            )

            const response = await api.post(
              `/store/carts/${cart.id}/line-items`,
              {
                variant_id: product.variants[0].id,
                quantity: 1,
              },
              storeHeadersWithCustomer
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 200,
                    compare_at_unit_price: 1500,
                    is_tax_inclusive: true,
                    quantity: 2,
                  }),
                ]),
              })
            )
          })
        })

        describe("with quantity based sale price lists", () => {
          let tieredVariantId
          let tieredCart

          beforeEach(async () => {
            const tieredProduct = (
              await api.post(
                `/admin/products`,
                {
                  title: "Medusa T-Shirt with tiered sale prices",
                  handle: "t-shirt-with-tiered-sale-prices",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["S"] }],
                  variants: [
                    {
                      title: "S",
                      sku: "SHIRT-S-BLACK-w-tiered-sale-prices",
                      options: { Size: "S" },
                      manage_inventory: false,
                      prices: [{ amount: 4000, currency_code: "usd" }],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            tieredVariantId = tieredProduct.variants[0].id

            await api.post(
              `/admin/price-lists`,
              {
                title: "tiered sale price list",
                description: "test",
                status: PriceListStatus.ACTIVE,
                type: PriceListType.SALE,
                prices: [
                  {
                    amount: 3799,
                    currency_code: "usd",
                    variant_id: tieredVariantId,
                    min_quantity: 3,
                    max_quantity: 4,
                  },
                  {
                    amount: 3599,
                    currency_code: "usd",
                    variant_id: tieredVariantId,
                    min_quantity: 5,
                  },
                ],
              },
              adminHeaders
            )

            tieredCart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeaders
              )
            ).data.cart
          })

          it("should re-calculate the price of a merged line item based on the resulting quantity", async () => {
            let response

            for (let i = 0; i < 3; i++) {
              response = await api.post(
                `/store/carts/${tieredCart.id}/line-items`,
                {
                  variant_id: tieredVariantId,
                  quantity: 1,
                },
                storeHeaders
              )

              expect(response.status).toEqual(200)
            }

            expect(response.data.cart.items).toHaveLength(1)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                variant_id: tieredVariantId,
                quantity: 3,
                unit_price: 3799,
                compare_at_unit_price: 4000,
              })
            )
          })

          it("should set compare_at_unit_price when a line item's quantity is updated", async () => {
            const itemId = (
              await api.post(
                `/store/carts/${tieredCart.id}/line-items`,
                {
                  variant_id: tieredVariantId,
                  quantity: 1,
                },
                storeHeaders
              )
            ).data.cart.items[0].id

            let response = await api.post(
              `/store/carts/${tieredCart.id}/line-items/${itemId}`,
              { quantity: 3 },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 3,
                unit_price: 3799,
                compare_at_unit_price: 4000,
              })
            )

            // Dropping back below the first tier resets the compare-at price
            response = await api.post(
              `/store/carts/${tieredCart.id}/line-items/${itemId}`,
              { quantity: 1 },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 1,
                unit_price: 4000,
                compare_at_unit_price: null,
              })
            )
          })
        })

        describe("with quantity based prices of different tax inclusivity", () => {
          let tieredVariantId
          let tieredCart

          beforeEach(async () => {
            const tieredProduct = (
              await api.post(
                `/admin/products`,
                {
                  title: "Medusa T-Shirt with mixed tax inclusivity",
                  handle: "t-shirt-with-mixed-tax-inclusivity",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["S"] }],
                  variants: [
                    {
                      title: "S",
                      sku: "SHIRT-S-BLACK-w-mixed-tax-inclusivity",
                      options: { Size: "S" },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 4000,
                          currency_code: "usd",
                          min_quantity: 1,
                          max_quantity: 2,
                        },
                        {
                          amount: 3000,
                          currency_code: "usd",
                          min_quantity: 3,
                          rules: { region_id: region.id },
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            tieredVariantId = tieredProduct.variants[0].id

            tieredCart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeaders
              )
            ).data.cart
          })

          it("should update is_tax_inclusive of a merged line item with its new price", async () => {
            let response = await api.post(
              `/store/carts/${tieredCart.id}/line-items`,
              { variant_id: tieredVariantId, quantity: 1 },
              storeHeaders
            )

            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 1,
                unit_price: 4000,
                is_tax_inclusive: true,
              })
            )

            response = await api.post(
              `/store/carts/${tieredCart.id}/line-items`,
              { variant_id: tieredVariantId, quantity: 2 },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.items).toHaveLength(1)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 3,
                unit_price: 3000,
                is_tax_inclusive: false,
              })
            )
          })

          it("should update is_tax_inclusive of a line item with its new price when its quantity is updated", async () => {
            const itemId = (
              await api.post(
                `/store/carts/${tieredCart.id}/line-items`,
                { variant_id: tieredVariantId, quantity: 1 },
                storeHeaders
              )
            ).data.cart.items[0].id

            let response = await api.post(
              `/store/carts/${tieredCart.id}/line-items/${itemId}`,
              { quantity: 3 },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 3,
                unit_price: 3000,
                is_tax_inclusive: false,
              })
            )

            response = await api.post(
              `/store/carts/${tieredCart.id}/line-items/${itemId}`,
              { quantity: 1 },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart.items[0]).toEqual(
              expect.objectContaining({
                quantity: 1,
                unit_price: 4000,
                is_tax_inclusive: true,
              })
            )
          })
        })

        describe("with manage_inventory true", () => {
          let inventoryItem
          beforeEach(async () => {
            await api.post(
              `/admin/products/${product.id}/variants/${product.variants[0].id}`,
              { manage_inventory: true },
              adminHeaders
            )

            inventoryItem = (
              await api.post(
                `/admin/inventory-items`,
                { sku: "bottle" },
                adminHeaders
              )
            ).data.inventory_item
          })

          describe("with allow_backorder true", () => {
            beforeEach(async () => {
              await api.post(
                `/admin/products/${product.id}/variants/${product.variants[0].id}`,
                { allow_backorder: true },
                adminHeaders
              )
            })

            it("should add item to cart even if no inventory locations", async () => {
              const response = await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )

              expect(response.status).toEqual(200)
            })

            it("should add item to cart even if inventory is empty", async () => {
              await api.post(
                `/admin/inventory-items/${inventoryItem.id}/location-levels/batch`,
                { create: [{ location_id: stockLocation.id }] },
                adminHeaders
              )

              const response = await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )

              expect(response.status).toEqual(200)
            })
          })
        })
      })

      describe("POST /store/carts/:id/line-items/:id", () => {
        let item
        let customerGroup

        beforeEach(async () => {
          cart = (
            await api.post(
              `/store/carts`,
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

          item = cart.items[0]

          customerGroup = (
            await api.post(
              "/admin/customer-groups",
              { name: "VIP" },
              adminHeaders
            )
          ).data.customer_group

          await api.post(
            `/admin/customer-groups/${customerGroup.id}/customers`,
            {
              add: [customer.id],
            },
            adminHeaders
          )
        })

        it("should update cart's line item", async () => {
          let response = await api.post(
            `/store/carts/${cart.id}/line-items/${item.id}`,
            {
              quantity: 2,
            },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  quantity: 2,
                }),
              ]),
            })
          )

          await api.post(
            `/admin/price-lists`,
            {
              title: "test price list",
              description: "test",
              status: PriceListStatus.ACTIVE,
              type: PriceListType.SALE,
              prices: [
                {
                  amount: 200,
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

          response = await api.post(
            `/store/carts/${cart.id}/line-items/${item.id}`,
            { quantity: 3 },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 200,
                  quantity: 3,
                }),
              ]),
            })
          )
        })
      })

      describe("POST /store/carts/:id/complete", () => {
        describe("should successfully complete cart", () => {
          beforeEach(async () => {
            const stockLocation = (
              await api.post(
                `/admin/stock-locations`,
                { name: "test location" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocation.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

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
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set

            await api.post(
              `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOption = (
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
                  prices: [{ currency_code: "usd", amount: 1000 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )
          })

          it("should successfully complete cart and fail on concurrent complete", async () => {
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

            await createCartCreditLinesWorkflow.run({
              input: [
                {
                  cart_id: cart.id,
                  amount: 100,
                  currency_code: "usd",
                  reference: "test",
                  reference_id: "test",
                },
              ],
              container: appContainer,
            })

            // Concurrently complete the cart
            const completedCart: any[] = []
            for (let i = 0; i < 5; i++) {
              completedCart.push(
                api
                  .post(`/store/carts/${cart.id}/complete`, {}, storeHeaders)
                  .catch((e) => e)
              )

              await setTimeout(25)
            }

            const all = await Promise.all(completedCart)

            const success = all.filter((res) => res.status === 200)
            const failure = all.filter((res) => res.status !== 200)

            const successData = success[0].data.order
            for (const res of success) {
              expect(res.data.order).toEqual(successData)
            }

            expect(failure.length).toBe(0)

            expect(successData).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                currency_code: "usd",
                credit_lines: [
                  expect.objectContaining({
                    amount: 100,
                    reference: "test",
                    reference_id: "test",
                  }),
                ],
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 1500,
                    compare_at_unit_price: null,
                    quantity: 1,
                  }),
                ]),
              })
            )
          })

          it("should successfully complete cart", async () => {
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

            await createCartCreditLinesWorkflow.run({
              input: [
                {
                  cart_id: cart.id,
                  amount: 100,
                  currency_code: "usd",
                  reference: "test",
                  reference_id: "test",
                },
              ],
              container: appContainer,
            })

            const response = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.order).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                currency_code: "usd",
                credit_lines: [
                  expect.objectContaining({
                    amount: 100,
                    reference: "test",
                    reference_id: "test",
                  }),
                ],
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 1500,
                    compare_at_unit_price: null,
                    quantity: 1,
                  }),
                ]),
              })
            )
          })

          it("should successfully complete cart with pre existing captured payment session", async () => {
            const paymentModule = appContainer.resolve(Modules.PAYMENT)

            const paymentCollection = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: cart.id },
                storeHeaders
              )
            ).data.payment_collection

            const paymentSession = await api
              .post(
                `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
                { provider_id: "pp_system_default" },
                storeHeaders
              )
              .then((res) => res.data.payment_collection.payment_sessions[0])

            // Authorize the payment session (creates a payment)
            const payment = await paymentModule.authorizePaymentSession(
              paymentSession.id,
              {}
            )

            // Capture the payment
            await paymentModule.capturePayment({
              payment_id: payment.id,
            })

            const updatedPaymentSession =
              await paymentModule.retrievePaymentSession(paymentSession.id, {
                relations: ["payment", "payment.captures"],
              })
            expect(updatedPaymentSession.payment.captures).toHaveLength(1)
            expect(updatedPaymentSession.status).toBe(
              PaymentSessionStatus.AUTHORIZED
            )

            // Complete the cart
            const response = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.order).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 1500,
                    compare_at_unit_price: null,
                    quantity: 1,
                  }),
                ]),
              })
            )
          })

          it("should successfully complete cart with credit lines alone", async () => {
            const oldCart = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            createCartCreditLinesWorkflow.run({
              input: [
                {
                  cart_id: oldCart.id,
                  amount: oldCart.total,
                  currency_code: "usd",
                  reference: "test",
                  reference_id: "test",
                },
              ],
              container: appContainer,
            })

            const response = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.order).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                currency_code: "usd",
                credit_line_total: 2395,
                discount_total: 105,
                credit_lines: [
                  expect.objectContaining({
                    amount: 2395,
                  }),
                ],
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 1500,
                    compare_at_unit_price: null,
                    quantity: 1,
                  }),
                ]),
              })
            )
          })

          it("should successfully complete cart with promotions", async () => {
            const oldCart = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            createCartCreditLinesWorkflow.run({
              input: [
                {
                  cart_id: oldCart.id,
                  amount: oldCart.total,
                  currency_code: "usd",
                  reference: "test",
                  reference_id: "test",
                },
              ],
              container: appContainer,
            })

            const cartResponse = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            const orderResponse = await api.get(
              `/store/orders/${cartResponse.data.order.id}?fields=+promotions.*`,
              storeHeaders
            )

            expect(cartResponse.status).toEqual(200)
            expect(orderResponse.data.order).toEqual(
              expect.objectContaining({
                promotions: [
                  expect.objectContaining({
                    code: promotion.code,
                  }),
                ],
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 1500,
                    compare_at_unit_price: null,
                    quantity: 1,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        amount: 100,
                        code: promotion.code,
                      }),
                    ]),
                  }),
                ]),
              })
            )
          })

          it("should fail to complete a cart if that would exceed the promotion limit", async () => {
            const product = (
              await api.post(
                `/admin/products`,
                {
                  status: ProductStatus.PUBLISHED,
                  title: "Product for camapign",
                  description: "test",
                  options: [
                    {
                      title: "Type",
                      values: ["L"],
                    },
                  ],
                  variants: [
                    {
                      title: "L",
                      sku: "campaign-product-l",
                      options: {
                        Type: "L",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 300,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            const campaign = (
              await api.post(
                `/admin/campaigns`,
                {
                  name: "TEST-1",
                  budget: {
                    type: "spend",
                    currency_code: "usd",
                    limit: 100, // -> promotions value can't exceed 100$
                  },
                  campaign_identifier: "PROMO_CAMPAIGN",
                },
                adminHeaders
              )
            ).data.campaign

            const promotion = (
              await api
                .post(
                  `/admin/promotions`,
                  {
                    code: "TEST_PROMO",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    is_tax_inclusive: true,
                    application_method: {
                      target_type: "items",
                      type: "fixed",
                      allocation: "across",
                      currency_code: "usd",
                      value: 100, // -> promotion applies 100$ fixed discount on the entire order
                    },
                    campaign_id: campaign.id,
                  },
                  adminHeaders
                )
                .catch((e) => console.log(e))
            ).data.promotion

            const cart1 = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(cart1).toEqual(
              expect.objectContaining({
                promotions: [
                  expect.objectContaining({
                    code: promotion.code,
                  }),
                ],
              })
            )

            const cart2 = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(cart2).toEqual(
              expect.objectContaining({
                promotions: [
                  expect.objectContaining({
                    code: promotion.code,
                  }),
                ],
              })
            )

            /**
             * At this point both carts have the same promotion applied successfully
             */

            const paymentCollection1 = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: cart1.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection1.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            const order1 = (
              await api.post(
                `/store/carts/${cart1.id}/complete`,
                {},
                storeHeaders
              )
            ).data.order

            expect(order1).toEqual(
              expect.objectContaining({ discount_total: 100 })
            )

            let campaignAfter = (
              await api.get(
                `/admin/campaigns/${campaign.id}?fields=budget.*`,
                adminHeaders
              )
            ).data.campaign

            expect(campaignAfter).toEqual(
              expect.objectContaining({
                budget: expect.objectContaining({
                  used: 100,
                  limit: 100,
                }),
              })
            )

            const paymentCollection2 = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: cart2.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection2.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            const response2 = await api
              .post(`/store/carts/${cart2.id}/complete`, {}, storeHeaders)
              .catch((e) => e)

            expect(response2.response.status).toEqual(400)
            expect(response2.response.data).toEqual(
              expect.objectContaining({
                type: "not_allowed",
                message: "Promotion usage exceeds the budget limit.",
              })
            )

            campaignAfter = (
              await api.get(
                `/admin/campaigns/${campaign.id}?fields=budget.*`,
                adminHeaders
              )
            ).data.campaign

            expect(campaignAfter).toEqual(
              expect.objectContaining({
                budget: expect.objectContaining({
                  used: 100,
                  limit: 100,
                }),
              })
            )
          })

          it("should fail to complete a cart if the promotion's campaign has ended", async () => {
            const product = (
              await api.post(
                `/admin/products`,
                {
                  status: ProductStatus.PUBLISHED,
                  title: "Product for ended campaign",
                  description: "test",
                  options: [
                    {
                      title: "Type",
                      values: ["L"],
                    },
                  ],
                  variants: [
                    {
                      title: "L",
                      sku: "ended-campaign-product-l",
                      options: {
                        Type: "L",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 300,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            const campaign = (
              await api.post(
                `/admin/campaigns`,
                {
                  name: "ENDING-CAMPAIGN",
                  campaign_identifier: "ENDING_CAMPAIGN",
                },
                adminHeaders
              )
            ).data.campaign

            const promotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "ENDING_PROMO",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_automatic: false,
                  application_method: {
                    target_type: "items",
                    type: "fixed",
                    allocation: "across",
                    currency_code: "usd",
                    value: 100,
                  },
                  campaign_id: campaign.id,
                },
                adminHeaders
              )
            ).data.promotion

            const promoCart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(promoCart.promotions).toEqual([
              expect.objectContaining({ code: promotion.code }),
            ])

            const paymentCollection = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: promoCart.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            await api.post(
              `/admin/campaigns/${campaign.id}`,
              { ends_at: new Date(Date.now() - 1000) },
              adminHeaders
            )

            const response = await api
              .post(`/store/carts/${promoCart.id}/complete`, {}, storeHeaders)
              .catch((e) => e)

            expect(response.response.status).toEqual(400)
            expect(response.response.data).toEqual(
              expect.objectContaining({
                type: "not_allowed",
                message: `Promotion ${promotion.code} is not active.`,
              })
            )

            const [cartAfter, promotionAfter] = await Promise.all([
              api
                .get(`/store/carts/${promoCart.id}`, storeHeaders)
                .then((res) => res.data.cart),
              api
                .get(`/admin/promotions/${promotion.id}`, adminHeaders)
                .then((res) => res.data.promotion),
            ])

            expect(cartAfter.completed_at).toBeNull()
            expect(promotionAfter.used).toEqual(0)
          })

          it("should successfully complete cart without shipping for digital products", async () => {
            /**
             * Product has a shipping profile so cart item should not require shipping
             */
            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product without inventory management",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 1500,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )
            ).data.cart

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

            expect(cart.items[0].requires_shipping).toEqual(false)

            const response = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.order).toEqual(
              expect.objectContaining({
                shipping_methods: [],
                items: expect.arrayContaining([
                  expect.objectContaining({
                    requires_shipping: false,
                  }),
                ]),
              })
            )
          })

          describe("with sale price lists", () => {
            let priceList

            beforeEach(async () => {
              priceList = (
                await api.post(
                  `/admin/price-lists`,
                  {
                    title: "test price list",
                    description: "test",
                    status: PriceListStatus.ACTIVE,
                    type: PriceListType.SALE,
                    prices: [
                      {
                        amount: 350,
                        currency_code: "usd",
                        variant_id: product.variants[0].id,
                      },
                    ],
                  },
                  adminHeaders
                )
              ).data.price_list

              await api.post(
                `/store/carts/${cart.id}/line-items`,
                { variant_id: product.variants[0].id, quantity: 1 },
                storeHeaders
              )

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
            })

            it("should add price from price list and set compare_at_unit_price for order item", async () => {
              const response = await api.post(
                `/store/carts/${cart.id}/complete`,
                {},
                storeHeaders
              )

              expect(response.status).toEqual(200)
              expect(response.data.order).toEqual(
                expect.objectContaining({
                  items: expect.arrayContaining([
                    expect.objectContaining({
                      unit_price: 350,
                      compare_at_unit_price: 1500,
                      is_tax_inclusive: true,
                      quantity: 2,
                    }),
                  ]),
                })
              )
            })
          })

          describe("with inventory kit", () => {
            let stockLocation
            let inventoryItem
            let product
            let cart
            beforeEach(async () => {
              stockLocation = (
                await api.post(
                  `/admin/stock-locations`,
                  { name: "test location" },
                  adminHeaders
                )
              ).data.stock_location

              inventoryItem = (
                await api.post(
                  `/admin/inventory-items`,
                  { sku: "bottle" },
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

              await api.post(
                `/admin/stock-locations/${stockLocation.id}/sales-channels`,
                { add: [salesChannel.id] },
                adminHeaders
              )

              product = (
                await api.post(
                  "/admin/products",
                  {
                    title: `Test fixture ${shippingProfile.id}`,
                    status: ProductStatus.PUBLISHED,
                    shipping_profile_id: shippingProfile.id,
                    options: [
                      { title: "pack", values: ["1-pack", "2-pack", "3-pack"] },
                    ],
                    variants: [
                      {
                        title: "2-pack",
                        sku: "2-pack",
                        inventory_items: [
                          {
                            inventory_item_id: inventoryItem.id,
                            required_quantity: 2,
                          },
                        ],
                        prices: [
                          {
                            currency_code: "usd",
                            amount: 100,
                          },
                        ],
                        options: {
                          pack: "2-pack",
                        },
                      },
                      {
                        title: "3-pack",
                        sku: "3-pack",
                        inventory_items: [
                          {
                            inventory_item_id: inventoryItem.id,
                            required_quantity: 3,
                          },
                        ],
                        prices: [
                          {
                            currency_code: "usd",
                            amount: 140,
                          },
                        ],
                        options: {
                          pack: "3-pack",
                        },
                      },
                    ],
                  },
                  adminHeaders
                )
              ).data.product

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: product.variants[0].id, quantity: 1 },
                      { variant_id: product.variants[1].id, quantity: 1 },
                    ],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              const fulfillmentSets = (
                await api.post(
                  `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
                  {
                    name: `Test-inventory`,
                    type: "test-type",
                  },
                  adminHeaders
                )
              ).data.stock_location.fulfillment_sets

              const fulfillmentSet = (
                await api.post(
                  `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
                  {
                    name: `Test-inventory`,
                    geo_zones: [{ type: "country", country_code: "US" }],
                  },
                  adminHeaders
                )
              ).data.fulfillment_set

              await api.post(
                `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
                { add: ["manual_test-provider"] },
                adminHeaders
              )

              const shippingOption = (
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
                    prices: [{ currency_code: "usd", amount: 1000 }],
                    rules: [],
                  },
                  adminHeaders
                )
              ).data.shipping_option

              await api.post(
                `/store/carts/${cart.id}/shipping-methods`,
                { option_id: shippingOption.id },
                storeHeaders
              )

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
            })

            it("should complete a cart with inventory item shared between variants", async () => {
              const response = await api.post(
                `/store/carts/${cart.id}/complete`,
                {},
                storeHeaders
              )

              expect(response.status).toEqual(200)
              expect(response.data.order).toEqual(
                expect.objectContaining({
                  items: expect.arrayContaining([
                    expect.objectContaining({
                      subtitle: "2-pack",
                      quantity: 1,
                    }),
                    expect.objectContaining({
                      subtitle: "3-pack",
                      quantity: 1,
                    }),
                  ]),
                })
              )

              const reservations = (
                await api.get(`/admin/reservations`, adminHeaders)
              ).data.reservations

              expect(reservations).toEqual(
                expect.arrayContaining([
                  expect.objectContaining({
                    location_id: stockLocation.id,
                    inventory_item_id: inventoryItem.id,
                    quantity: 2, // 2-pack
                    inventory_item: expect.objectContaining({
                      id: inventoryItem.id,
                      sku: "bottle",
                      reserved_quantity: 5,
                      stocked_quantity: 10,
                    }),
                  }),
                  expect.objectContaining({
                    location_id: stockLocation.id,
                    inventory_item_id: inventoryItem.id,
                    quantity: 3, // 3-pack
                    inventory_item: expect.objectContaining({
                      id: inventoryItem.id,
                      sku: "bottle",
                      reserved_quantity: 5,
                      stocked_quantity: 10,
                    }),
                  }),
                ])
              )
            })
          })

          describe("with fractional inventory kit", () => {
            let stockLocation
            let inventoryItem
            let product
            let cart
            let quarterPound
            let halfPound
            let pound

            beforeEach(async () => {
              stockLocation = (
                await api.post(
                  `/admin/stock-locations`,
                  { name: "test location" },
                  adminHeaders
                )
              ).data.stock_location

              inventoryItem = (
                await api.post(
                  `/admin/inventory-items`,
                  { sku: "strain", unit_of_measure: "lb" },
                  adminHeaders
                )
              ).data.inventory_item

              await api.post(
                `/admin/inventory-items/${inventoryItem.id}/location-levels`,
                {
                  location_id: stockLocation.id,
                  stocked_quantity: 100,
                },
                adminHeaders
              )

              await api.post(
                `/admin/stock-locations/${stockLocation.id}/sales-channels`,
                { add: [salesChannel.id] },
                adminHeaders
              )

              // Three sizes sold out of a single shared pound pool
              product = (
                await api.post(
                  "/admin/products",
                  {
                    title: `Test fractional fixture ${shippingProfile.id}`,
                    status: ProductStatus.PUBLISHED,
                    shipping_profile_id: shippingProfile.id,
                    options: [
                      { title: "size", values: ["quarter", "half", "pound"] },
                    ],
                    variants: [
                      {
                        title: "quarter-pound",
                        sku: "quarter-pound",
                        inventory_items: [
                          {
                            inventory_item_id: inventoryItem.id,
                            required_quantity: 0.25,
                          },
                        ],
                        prices: [{ currency_code: "usd", amount: 100 }],
                        options: { size: "quarter" },
                      },
                      {
                        title: "half-pound",
                        sku: "half-pound",
                        inventory_items: [
                          {
                            inventory_item_id: inventoryItem.id,
                            required_quantity: 0.5,
                          },
                        ],
                        prices: [{ currency_code: "usd", amount: 180 }],
                        options: { size: "half" },
                      },
                      {
                        title: "pound",
                        sku: "pound",
                        inventory_items: [
                          {
                            inventory_item_id: inventoryItem.id,
                            required_quantity: 1,
                          },
                        ],
                        prices: [{ currency_code: "usd", amount: 340 }],
                        options: { size: "pound" },
                      },
                    ],
                  },
                  adminHeaders
                )
              ).data.product

              quarterPound = product.variants.find(
                (v) => v.sku === "quarter-pound"
              )
              halfPound = product.variants.find((v) => v.sku === "half-pound")
              pound = product.variants.find((v) => v.sku === "pound")

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: quarterPound.id, quantity: 1 },
                      { variant_id: halfPound.id, quantity: 1 },
                      { variant_id: pound.id, quantity: 1 },
                    ],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              const fulfillmentSets = (
                await api.post(
                  `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
                  {
                    name: `Test-fractional-inventory`,
                    type: "test-type",
                  },
                  adminHeaders
                )
              ).data.stock_location.fulfillment_sets

              const fulfillmentSet = (
                await api.post(
                  `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
                  {
                    name: `Test-fractional-inventory`,
                    geo_zones: [{ type: "country", country_code: "US" }],
                  },
                  adminHeaders
                )
              ).data.fulfillment_set

              await api.post(
                `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
                { add: ["manual_test-provider"] },
                adminHeaders
              )

              const shippingOption = (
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
                    prices: [{ currency_code: "usd", amount: 1000 }],
                    rules: [],
                  },
                  adminHeaders
                )
              ).data.shipping_option

              await api.post(
                `/store/carts/${cart.id}/shipping-methods`,
                { option_id: shippingOption.id },
                storeHeaders
              )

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
            })

            it("should respect fractional availability when adding line items", async () => {
              // Drop the pool down to a single pound
              await api.post(
                `/admin/inventory-items/${inventoryItem.id}/location-levels/${stockLocation.id}`,
                { stocked_quantity: 1 },
                adminHeaders
              )

              const emptyCart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              // 4 x 0.25 lb consumes exactly the 1 lb available
              const response = await api.post(
                `/store/carts/${emptyCart.id}/line-items`,
                { variant_id: quarterPound.id, quantity: 4 },
                storeHeaders
              )

              expect(response.status).toEqual(200)

              // a fifth quarter pound would need 1.25 lb
              const { response: errorResponse } = await api
                .post(
                  `/store/carts/${emptyCart.id}/line-items`,
                  { variant_id: quarterPound.id, quantity: 1 },
                  storeHeaders
                )
                .catch((e) => e)

              expect(errorResponse.status).toEqual(400)
              expect(errorResponse.data.message).toEqual(
                "Some variant does not have the required inventory"
              )
            })

            it("should complete a cart consuming fractional quantities of a shared inventory item", async () => {
              const response = await api.post(
                `/store/carts/${cart.id}/complete`,
                {},
                storeHeaders
              )

              expect(response.status).toEqual(200)
              expect(response.data.order).toEqual(
                expect.objectContaining({
                  items: expect.arrayContaining([
                    expect.objectContaining({
                      subtitle: "quarter-pound",
                      quantity: 1,
                    }),
                    expect.objectContaining({
                      subtitle: "half-pound",
                      quantity: 1,
                    }),
                    expect.objectContaining({
                      subtitle: "pound",
                      quantity: 1,
                    }),
                  ]),
                })
              )

              const reservations = (
                await api.get(`/admin/reservations`, adminHeaders)
              ).data.reservations

              // 0.25 + 0.5 + 1 = 1.75 lb reserved against a 100 lb pool
              const reservedRollup = expect.objectContaining({
                id: inventoryItem.id,
                sku: "strain",
                unit_of_measure: "lb",
                reserved_quantity: 1.75,
                stocked_quantity: 100,
              })

              expect(reservations).toEqual(
                expect.arrayContaining([
                  expect.objectContaining({
                    location_id: stockLocation.id,
                    inventory_item_id: inventoryItem.id,
                    quantity: 0.25, // quarter-pound
                    inventory_item: reservedRollup,
                  }),
                  expect.objectContaining({
                    location_id: stockLocation.id,
                    inventory_item_id: inventoryItem.id,
                    quantity: 0.5, // half-pound
                    inventory_item: reservedRollup,
                  }),
                  expect.objectContaining({
                    location_id: stockLocation.id,
                    inventory_item_id: inventoryItem.id,
                    quantity: 1, // pound
                    inventory_item: reservedRollup,
                  }),
                ])
              )

              const levels = (
                await api.get(
                  `/admin/inventory-items/${inventoryItem.id}/location-levels`,
                  adminHeaders
                )
              ).data.inventory_levels

              expect(levels).toEqual([
                expect.objectContaining({
                  location_id: stockLocation.id,
                  stocked_quantity: 100,
                  reserved_quantity: 1.75,
                  available_quantity: 98.25,
                }),
              ])
            })
          })
        })

        it("should preserve tax line data field on order after cart completion", async () => {
          const taxService = appContainer.resolve(Modules.TAX)
          await taxService.createTaxRegions([
            {
              country_code: "GB",
              provider_id: "tp_tax-data-provider_data-provider",
              default_tax_rate: {
                name: "GB Standard Rate",
                rate: 20,
                code: "GB_STD",
              },
            },
          ])

          const gbRegion = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "GB Tax Data",
                currency_code: "gbp",
                countries: ["gb"],
              },
              adminHeaders
            )
          ).data.region

          const gbProduct = (
            await api.post(
              "/admin/products",
              {
                title: "GB Tax Test Product",
                status: ProductStatus.PUBLISHED,
                options: [{ title: "Size", values: ["S"] }],
                variants: [
                  {
                    title: "S",
                    manage_inventory: false,
                    options: { Size: "S" },
                    prices: [{ amount: 1000, currency_code: "gbp" }],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          const gbCart = (
            await api.post(
              "/store/carts",
              {
                currency_code: "gbp",
                region_id: gbRegion.id,
                sales_channel_id: salesChannel.id,
                shipping_address: {
                  address_1: "1 Oxford Street",
                  city: "London",
                  country_code: "GB",
                  postal_code: "W1D 1AN",
                },
                items: [{ variant_id: gbProduct.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const paymentCollection = (
            await api.post(
              "/store/payment-collections",
              { cart_id: gbCart.id },
              storeHeaders
            )
          ).data.payment_collection

          await api.post(
            `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
            { provider_id: "pp_system_default" },
            storeHeaders
          )

          const response = await api.post(
            `/store/carts/${gbCart.id}/complete`,
            {},
            storeHeaders
          )

          expect(response.status).toEqual(200)

          const order = (
            await api.get(
              `/admin/orders/${response.data.order.id}?fields=items.tax_lines.*`,
              adminHeaders
            )
          ).data.order

          expect(order.items[0].tax_lines).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                code: "GB_STD",
                provider_id: "tax-data-provider",
                data: { state_rate: 4.0, county_rate: 3.0, city_rate: 1.9 },
              }),
            ])
          )
        })

        describe("shipping country required for taxes", () => {
          const setupTaxedCart = async (countries: string[]) => {
            const taxService = appContainer.resolve(Modules.TAX)
            await taxService.createTaxRegions(
              countries.map((country_code) => ({
                country_code,
                provider_id: "tp_system",
                default_tax_rate: {
                  name: "Standard Rate",
                  rate: 20,
                  code: "STD",
                },
              }))
            )

            const taxedRegion = (
              await api.post(
                "/admin/regions",
                {
                  payment_providers: ["pp_system_default"],
                  name: "Taxed Region",
                  currency_code: "eur",
                  countries,
                },
                adminHeaders
              )
            ).data.region

            const taxedProduct = (
              await api.post(
                "/admin/products",
                {
                  title: "Taxed Product",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["S"] }],
                  variants: [
                    {
                      title: "S",
                      manage_inventory: false,
                      options: { Size: "S" },
                      prices: [{ amount: 1000, currency_code: "eur" }],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            const taxedCart = (
              await api.post(
                "/store/carts",
                {
                  currency_code: "eur",
                  region_id: taxedRegion.id,
                  sales_channel_id: salesChannel.id,
                  items: [
                    { variant_id: taxedProduct.variants[0].id, quantity: 1 },
                  ],
                },
                storeHeaders
              )
            ).data.cart

            const paymentCollection = (
              await api.post(
                "/store/payment-collections",
                { cart_id: taxedCart.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            return taxedCart
          }

          it("should keep the country and taxes of a single-country region cart when the shipping address is updated without a country code", async () => {
            const taxedCart = await setupTaxedCart(["gb"])

            const updated = (
              await api.post(
                `/store/carts/${taxedCart.id}`,
                { shipping_address: { first_name: "Test" } },
                storeHeaders
              )
            ).data.cart

            expect(updated.shipping_address.country_code).toEqual("gb")
            expect(updated.items[0].tax_lines).toEqual([
              expect.objectContaining({ code: "STD", rate: 20 }),
            ])

            const response = await api.post(
              `/store/carts/${taxedCart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.order.tax_total).toEqual(200)
          })

          it("should fail to complete a cart with automatic taxes when the shipping address has no country code", async () => {
            const taxedCart = await setupTaxedCart(["fr", "es"])

            await api.post(
              `/store/carts/${taxedCart.id}`,
              { shipping_address: { first_name: "Test" } },
              storeHeaders
            )

            const response = await api
              .post(`/store/carts/${taxedCart.id}/complete`, {}, storeHeaders)
              .catch((e) => e.response)

            expect(response.status).toEqual(400)
            expect(response.data.message).toEqual(
              "Cannot complete a cart whose shipping address has no country, as it's required to calculate taxes"
            )
          })

          it("should fail to complete a cart whose shipping address country is not within its region", async () => {
            const taxedCart = await setupTaxedCart(["gb"])

            await appContainer.resolve(Modules.CART).updateCarts(taxedCart.id, {
              shipping_address: { country_code: "us" },
            })

            const response = await api
              .post(`/store/carts/${taxedCart.id}/complete`, {}, storeHeaders)
              .catch((e) => e.response)

            expect(response.status).toEqual(400)
            expect(response.data.message).toEqual(
              "Country with code us is not within region Taxed Region"
            )
          })
        })

        describe("empty cart validation", () => {
          it("should fail to complete an empty cart via the store endpoint", async () => {
            const emptyCart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            const paymentCollection = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: emptyCart.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            const error = await api
              .post(`/store/carts/${emptyCart.id}/complete`, {}, storeHeaders)
              .catch((e) => e)

            expect(error.response.status).toEqual(400)
            expect(error.response.data.message).toEqual(
              "Cannot complete a cart with no items"
            )
          })

          it("should successfully complete a cart with items (regression guard)", async () => {
            const cartWithItems = (
              await api.post(
                `/store/carts`,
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

            const stockLocation = (
              await api.post(
                `/admin/stock-locations`,
                { name: "test location regression" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocation.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

            const fulfillmentSets = (
              await api.post(
                `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
                {
                  name: `Test-regression-${shippingProfile.id}`,
                  type: "test-type",
                },
                adminHeaders
              )
            ).data.stock_location.fulfillment_sets

            const fulfillmentSet = (
              await api.post(
                `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
                {
                  name: `Test-regression-${shippingProfile.id}`,
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set

            await api.post(
              `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOption = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: `Test shipping regression ${fulfillmentSet.id}`,
                  service_zone_id: fulfillmentSet.service_zones[0].id,
                  shipping_profile_id: shippingProfile.id,
                  provider_id: "manual_test-provider",
                  price_type: "flat",
                  type: {
                    label: "Test type",
                    description: "Test description",
                    code: "test-code",
                  },
                  prices: [{ currency_code: "usd", amount: 1000 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            await api.post(
              `/store/carts/${cartWithItems.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )

            const paymentCollection = (
              await api.post(
                `/store/payment-collections`,
                { cart_id: cartWithItems.id },
                storeHeaders
              )
            ).data.payment_collection

            await api.post(
              `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
              { provider_id: "pp_system_default" },
              storeHeaders
            )

            const response = await api.post(
              `/store/carts/${cartWithItems.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.type).toEqual("order")
            expect(response.data.order).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    quantity: 1,
                  }),
                ]),
              })
            )
          })
        })

        describe("shipping validation", () => {
          it("should fail to complete the cart if no shipping method is selected and items require shipping", async () => {
            const cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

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

            const response = await api
              .post(`/store/carts/${cart.id}/complete`, {}, storeHeaders)
              .catch((e) => e)

            expect(response.response.status).toEqual(400)
            expect(response.response.data.message).toEqual(
              "No shipping method selected but the cart contains items that require shipping."
            )
          })

          it("should fail to complete the cart if the shipping profile of a product is not supported by the shipping method", async () => {
            const stockLocation = (
              await api.post(
                `/admin/stock-locations`,
                { name: "test location" },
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
                `/admin/shipping-profiles`,
                { name: `test-${stockLocation.id}`, type: "default" },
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
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set

            await api.post(
              `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOption = (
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
                  prices: [{ currency_code: "usd", amount: 1000 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            const specialShippingProfile = (
              await api.post(
                `/admin/shipping-profiles`,
                { name: "special-shipping-profile", type: "special" },
                adminHeaders
              )
            ).data.shipping_profile

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "test product",
                  status: ProductStatus.PUBLISHED,
                  description: "test",
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 1500,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                  shipping_profile_id: specialShippingProfile.id, // --> product has a different shipping profile than
                },
                adminHeaders
              )
            ).data.product

            const cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                  promo_codes: [promotion.code],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )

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

            const response = await api
              .post(`/store/carts/${cart.id}/complete`, {}, storeHeaders)
              .catch((e) => e)

            expect(response.response.status).toEqual(400)
            expect(response.response.data.message).toEqual(
              "The cart items require shipping profiles that are not satisfied by the current shipping methods"
            )
          })

          it("should complete a cart that spans two shipping profiles when each profile has a shipping method", async () => {
            // --- Profile A setup ---
            const stockLocationA = (
              await api.post(
                `/admin/stock-locations`,
                { name: "location-profile-a" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocationA.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

            const shippingProfileA = (
              await api.post(
                `/admin/shipping-profiles`,
                { name: "profile-a", type: "default" },
                adminHeaders
              )
            ).data.shipping_profile

            const fulfillmentSetA = (
              await api.post(
                `/admin/stock-locations/${stockLocationA.id}/fulfillment-sets?fields=*fulfillment_sets`,
                { name: "fs-profile-a", type: "test-type" },
                adminHeaders
              )
            ).data.stock_location.fulfillment_sets[0]

            const serviceZoneA = (
              await api.post(
                `/admin/fulfillment-sets/${fulfillmentSetA.id}/service-zones`,
                {
                  name: "sz-profile-a",
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set.service_zones[0]

            await api.post(
              `/admin/stock-locations/${stockLocationA.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOptionA = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "shipping-option-a",
                  service_zone_id: serviceZoneA.id,
                  shipping_profile_id: shippingProfileA.id,
                  provider_id: "manual_test-provider",
                  price_type: "flat",
                  type: {
                    label: "Standard",
                    description: "Standard",
                    code: "standard",
                  },
                  prices: [{ currency_code: "usd", amount: 500 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            const productA = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product Profile A",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["One"] }],
                  variants: [
                    {
                      title: "One",
                      sku: "product-a-sku",
                      options: { Size: "One" },
                      manage_inventory: false,
                      prices: [{ amount: 1000, currency_code: "usd" }],
                    },
                  ],
                  shipping_profile_id: shippingProfileA.id,
                },
                adminHeaders
              )
            ).data.product

            // --- Profile B setup ---
            const stockLocationB = (
              await api.post(
                `/admin/stock-locations`,
                { name: "location-profile-b" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocationB.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

            const shippingProfileB = (
              await api.post(
                `/admin/shipping-profiles`,
                { name: "profile-b", type: "default" },
                adminHeaders
              )
            ).data.shipping_profile

            const fulfillmentSetB = (
              await api.post(
                `/admin/stock-locations/${stockLocationB.id}/fulfillment-sets?fields=*fulfillment_sets`,
                { name: "fs-profile-b", type: "test-type" },
                adminHeaders
              )
            ).data.stock_location.fulfillment_sets[0]

            const serviceZoneB = (
              await api.post(
                `/admin/fulfillment-sets/${fulfillmentSetB.id}/service-zones`,
                {
                  name: "sz-profile-b",
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set.service_zones[0]

            await api.post(
              `/admin/stock-locations/${stockLocationB.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOptionB = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "shipping-option-b",
                  service_zone_id: serviceZoneB.id,
                  shipping_profile_id: shippingProfileB.id,
                  provider_id: "manual_test-provider",
                  price_type: "flat",
                  type: {
                    label: "Express",
                    description: "Express",
                    code: "express",
                  },
                  prices: [{ currency_code: "usd", amount: 1000 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            const productB = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product Profile B",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["One"] }],
                  variants: [
                    {
                      title: "One",
                      sku: "product-b-sku",
                      options: { Size: "One" },
                      manage_inventory: false,
                      prices: [{ amount: 2000, currency_code: "usd" }],
                    },
                  ],
                  shipping_profile_id: shippingProfileB.id,
                },
                adminHeaders
              )
            ).data.product

            // --- Cart with items from both profiles ---
            const cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [
                    { variant_id: productA.variants[0].id, quantity: 1 },
                    { variant_id: productB.variants[0].id, quantity: 1 },
                  ],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            // Add shipping method for profile A
            await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOptionA.id },
              storeHeaders
            )

            // Add shipping method for profile B — with the fix this should NOT remove profile A's method
            const cartAfterBothMethods = (
              await api.post(
                `/store/carts/${cart.id}/shipping-methods`,
                { option_id: shippingOptionB.id },
                storeHeaders
              )
            ).data.cart

            // Both methods must be present and shipping total must reflect both (500 + 1000 = 1500)
            expect(cartAfterBothMethods.shipping_methods).toHaveLength(2)
            expect(
              cartAfterBothMethods.shipping_methods
                .map((sm) => sm.shipping_option_id)
                .sort()
            ).toEqual([shippingOptionA.id, shippingOptionB.id].sort())
            expect(cartAfterBothMethods.shipping_total).toEqual(1500)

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

            const response = await api.post(
              `/store/carts/${cart.id}/complete`,
              {},
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.type).toEqual("order")
            expect(response.data.order).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                shipping_total: 1500,
              })
            )
          })

          it("should auto-remove a shipping method when the last item for its profile is removed from the cart", async () => {
            // --- Profile A setup ---
            const stockLocationA = (
              await api.post(
                `/admin/stock-locations`,
                { name: "location-orphan-a" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocationA.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

            const shippingProfileA = (
              await api.post(
                `/admin/shipping-profiles`,
                { name: "profile-orphan-a", type: "default" },
                adminHeaders
              )
            ).data.shipping_profile

            const fulfillmentSetA = (
              await api.post(
                `/admin/stock-locations/${stockLocationA.id}/fulfillment-sets?fields=*fulfillment_sets`,
                { name: "fs-orphan-a", type: "test-type" },
                adminHeaders
              )
            ).data.stock_location.fulfillment_sets[0]

            const serviceZoneA = (
              await api.post(
                `/admin/fulfillment-sets/${fulfillmentSetA.id}/service-zones`,
                {
                  name: "sz-orphan-a",
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set.service_zones[0]

            await api.post(
              `/admin/stock-locations/${stockLocationA.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOptionA = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "shipping-option-orphan-a",
                  service_zone_id: serviceZoneA.id,
                  shipping_profile_id: shippingProfileA.id,
                  provider_id: "manual_test-provider",
                  price_type: "flat",
                  type: {
                    label: "Standard",
                    description: "Standard",
                    code: "standard",
                  },
                  prices: [{ currency_code: "usd", amount: 500 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            const productA = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product Orphan Profile A",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["One"] }],
                  variants: [
                    {
                      title: "One",
                      sku: "product-orphan-a-sku",
                      options: { Size: "One" },
                      manage_inventory: false,
                      prices: [{ amount: 1000, currency_code: "usd" }],
                    },
                  ],
                  shipping_profile_id: shippingProfileA.id,
                },
                adminHeaders
              )
            ).data.product

            // --- Profile B setup ---
            const stockLocationB = (
              await api.post(
                `/admin/stock-locations`,
                { name: "location-orphan-b" },
                adminHeaders
              )
            ).data.stock_location

            await api.post(
              `/admin/stock-locations/${stockLocationB.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )

            const shippingProfileB = (
              await api.post(
                `/admin/shipping-profiles`,
                { name: "profile-orphan-b", type: "default" },
                adminHeaders
              )
            ).data.shipping_profile

            const fulfillmentSetB = (
              await api.post(
                `/admin/stock-locations/${stockLocationB.id}/fulfillment-sets?fields=*fulfillment_sets`,
                { name: "fs-orphan-b", type: "test-type" },
                adminHeaders
              )
            ).data.stock_location.fulfillment_sets[0]

            const serviceZoneB = (
              await api.post(
                `/admin/fulfillment-sets/${fulfillmentSetB.id}/service-zones`,
                {
                  name: "sz-orphan-b",
                  geo_zones: [{ type: "country", country_code: "US" }],
                },
                adminHeaders
              )
            ).data.fulfillment_set.service_zones[0]

            await api.post(
              `/admin/stock-locations/${stockLocationB.id}/fulfillment-providers`,
              { add: ["manual_test-provider"] },
              adminHeaders
            )

            const shippingOptionB = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "shipping-option-orphan-b",
                  service_zone_id: serviceZoneB.id,
                  shipping_profile_id: shippingProfileB.id,
                  provider_id: "manual_test-provider",
                  price_type: "flat",
                  type: {
                    label: "Express",
                    description: "Express",
                    code: "express",
                  },
                  prices: [{ currency_code: "usd", amount: 1000 }],
                  rules: [],
                },
                adminHeaders
              )
            ).data.shipping_option

            const productB = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product Orphan Profile B",
                  status: ProductStatus.PUBLISHED,
                  options: [{ title: "Size", values: ["One"] }],
                  variants: [
                    {
                      title: "One",
                      sku: "product-orphan-b-sku",
                      options: { Size: "One" },
                      manage_inventory: false,
                      prices: [{ amount: 2000, currency_code: "usd" }],
                    },
                  ],
                  shipping_profile_id: shippingProfileB.id,
                },
                adminHeaders
              )
            ).data.product

            // --- Cart with items from both profiles ---
            const cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [
                    { variant_id: productA.variants[0].id, quantity: 1 },
                    { variant_id: productB.variants[0].id, quantity: 1 },
                  ],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            // Add shipping methods for both profiles
            await api.post(
              `/store/carts/${cart.id}/shipping-methods`,
              [
                { option_id: shippingOptionA.id },
                { option_id: shippingOptionB.id },
              ],
              storeHeaders
            )

            // Confirm both shipping methods are present
            const cartWithBothMethods = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            expect(cartWithBothMethods.shipping_methods).toHaveLength(2)

            // Find the line item for profile A's product
            const lineItemA = cartWithBothMethods.items.find(
              (item) => item.variant_id === productA.variants[0].id
            )

            // Remove the last item belonging to profile A (quantity 0 triggers removal)
            await api.post(
              `/store/carts/${cart.id}/line-items/${lineItemA.id}`,
              { quantity: 0 },
              storeHeaders
            )

            // Profile A's shipping method should have been auto-removed
            const cartAfterRemoval = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            expect(cartAfterRemoval.shipping_methods).toHaveLength(1)
            expect(
              cartAfterRemoval.shipping_methods[0].shipping_option_id
            ).toEqual(shippingOptionB.id)
          })
        })
      })

      describe("POST /store/carts/:id", () => {
        let otherRegion

        beforeEach(async () => {
          const cartData = {
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: region.id,
            shipping_address: shippingAddressData,
            items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            promo_codes: [promotion.code],
          }

          cart = (await api.post(`/store/carts`, cartData, storeHeaders)).data
            .cart

          otherRegion = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "dk",
                currency_code: "dkk",
                countries: ["dk"],
              },
              adminHeaders
            )
          ).data.region
        })

        describe("with a publishable key scoped to sales channels", () => {
          let otherSalesChannel
          let scopedStoreHeaders

          beforeEach(async () => {
            otherSalesChannel = (
              await api.post(
                "/admin/sales-channels",
                { name: "Wholesale", description: "channel" },
                adminHeaders
              )
            ).data.sales_channel

            const scopedKey = await generatePublishableKey(appContainer)
            scopedStoreHeaders = generateStoreHeaders({
              publishableKey: scopedKey,
            })

            await api.post(
              `/admin/api-keys/${scopedKey.id}/sales-channels`,
              { add: [salesChannel.id] },
              adminHeaders
            )
          })

          it("should fail to update the sales channel to one that isn't associated with the publishable key", async () => {
            const response = await api
              .post(
                `/store/carts/${cart.id}`,
                { sales_channel_id: otherSalesChannel.id },
                scopedStoreHeaders
              )
              .catch((e) => e.response)

            expect(response.status).toEqual(400)
            expect(response.data.errors).toEqual([
              `Sales channel ID in payload ${otherSalesChannel.id} is not associated with the Publishable API Key in the header.`,
            ])

            const unchanged = (
              await api.get(
                `/store/carts/${cart.id}?fields=+sales_channel_id`,
                scopedStoreHeaders
              )
            ).data.cart

            expect(unchanged.sales_channel_id).toEqual(salesChannel.id)
          })

          it("should update the cart when the sales channel is associated with the publishable key or isn't passed", async () => {
            const withChannel = await api.post(
              `/store/carts/${cart.id}`,
              { sales_channel_id: salesChannel.id },
              scopedStoreHeaders
            )

            expect(withChannel.status).toEqual(200)

            const withoutChannel = await api.post(
              `/store/carts/${cart.id}`,
              { email: "tony@stark-industries.com" },
              scopedStoreHeaders
            )

            expect(withoutChannel.status).toEqual(200)
            expect(withoutChannel.data.cart.email).toEqual(
              "tony@stark-industries.com"
            )
          })
        })

        it("should update prices when region is changed", async () => {
          let updated = await api.post(
            `/store/carts/${cart.id}/line-items`,
            { variant_id: product.variants[0].id, quantity: 1 },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: [
                expect.objectContaining({
                  unit_price: 1500,
                  quantity: 2,
                }),
              ],
            })
          )

          updated = await api.post(
            `/store/carts/${cart.id}`,
            { region_id: otherRegion.id },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "dkk",
              items: [
                expect.objectContaining({
                  unit_price: 1300,
                  quantity: 2,
                }),
              ],
            })
          )

          updated = await api.post(
            `/store/carts/${cart.id}/line-items`,
            { variant_id: product.variants[0].id, quantity: 1 },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "dkk",
              items: [
                expect.objectContaining({
                  unit_price: 1300,
                  quantity: 3,
                }),
              ],
            })
          )
        })

        it("should update a cart with promo codes with a replace action", async () => {
          const newPromotion = (
            await api.post(
              `/admin/promotions`,
              {
                code: "PROMOTION_TEST",
                type: PromotionType.STANDARD,
                status: PromotionStatus.ACTIVE,
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "across",
                  currency_code: "usd",
                  value: 1000,
                  apply_to_quantity: 1,
                  target_rules: [
                    {
                      attribute: "items.product_id",
                      operator: PromotionRuleOperator.IN,
                      values: [product.id],
                    },
                  ],
                },
              },
              adminHeaders
            )
          ).data.promotion

          await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          // Should remove earlier adjustments from other promocodes
          let updated = await api.post(
            `/store/carts/${cart.id}`,
            { promo_codes: [newPromotion.code] },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  adjustments: [
                    expect.objectContaining({
                      code: newPromotion.code,
                    }),
                  ],
                }),
              ],
            })
          )

          // Should remove all adjustments from other promo codes
          updated = await api.post(
            `/store/carts/${cart.id}`,
            { promo_codes: [] },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  adjustments: [],
                }),
              ],
            })
          )
        })

        it("should not add a promotion that belongs to a different currency than the cart", async () => {
          const newPromotion = (
            await api.post(
              `/admin/promotions`,
              {
                code: "PROMOTION_TEST",
                type: PromotionType.STANDARD,
                status: PromotionStatus.ACTIVE,
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "across",
                  // Set for EUR currency, different from USD Currency of the cart
                  currency_code: "eur",
                  value: 1000,
                  apply_to_quantity: 1,
                },
              },
              adminHeaders
            )
          ).data.promotion

          await api.post(
            `/store/carts/${cart.id}/line-items`,
            {
              variant_id: product.variants[0].id,
              quantity: 1,
            },
            storeHeaders
          )

          const updated = await api.post(
            `/store/carts/${cart.id}`,
            { promo_codes: [newPromotion.code] },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  adjustments: [],
                }),
              ],
            })
          )
        })

        it("should not generate tax lines if automatic taxes is false", async () => {
          let updated = await api.post(
            `/store/carts/${cart.id}`,
            {},
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
              ],
            })
          )

          updated = await api.post(
            `/store/carts/${cart.id}`,
            { region_id: noAutomaticRegion.id },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  tax_lines: [],
                }),
              ],
            })
          )
        })

        it("should refresh tax lines when the shipping address province changes", async () => {
          let updated = await api.post(
            `/store/carts/${cart.id}`,
            {},
            storeHeaders
          )

          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                    }),
                  ],
                }),
              ],
            })
          )

          updated = await api.post(
            `/store/carts/${cart.id}`,
            {
              shipping_address: {
                ...shippingAddressData,
                country_code: "us",
                province: "NY",
              },
            },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_address: expect.objectContaining({ province: "NY" }),
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "NY Default Rate",
                      code: "NYDEFAULT",
                      rate: 6,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("should refresh tax lines when a country-only shipping address is set on a multi-country region cart", async () => {
          const euRegion = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "Europe",
                currency_code: "eur",
                countries: ["de", "ca"],
              },
              adminHeaders
            )
          ).data.region

          // A multi-country region doesn't auto-assign a country, so the item
          // is added before the cart has a shipping country.
          const euCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "eur",
                sales_channel_id: salesChannel.id,
                region_id: euRegion.id,
                items: [{ variant_id: product.variants[0].id, quantity: 2 }],
              },
              storeHeaders
            )
          ).data.cart

          // Without a country on the cart, items carry no tax lines.
          expect(euCart.items).toEqual([
            expect.objectContaining({ tax_lines: [] }),
          ])

          // Setting a country-only address (no province) must refresh taxes.
          const updated = await api.post(
            `/store/carts/${euCart.id}`,
            { shipping_address: { country_code: "de" } },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: euCart.id,
              shipping_address: expect.objectContaining({ country_code: "de" }),
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "Germany Default Rate",
                      code: "DE19",
                      rate: 19,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("should refresh tax lines when the shipping country changes within a multi-country region", async () => {
          const euRegion = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "Europe",
                currency_code: "eur",
                countries: ["de", "ca"],
              },
              adminHeaders
            )
          ).data.region

          const euCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "eur",
                sales_channel_id: salesChannel.id,
                region_id: euRegion.id,
                items: [{ variant_id: product.variants[0].id, quantity: 2 }],
                shipping_address: { country_code: "de" },
              },
              storeHeaders
            )
          ).data.cart

          expect(euCart.items).toEqual([
            expect.objectContaining({
              tax_lines: [
                expect.objectContaining({
                  code: "DE19",
                  rate: 19,
                }),
              ],
            }),
          ])

          // Switching the country (still no province) must re-tax at the new
          // country's rate.
          const updated = await api.post(
            `/store/carts/${euCart.id}`,
            { shipping_address: { country_code: "ca" } },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: euCart.id,
              shipping_address: expect.objectContaining({ country_code: "ca" }),
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "Canada Default Rate",
                      code: "CA_DEF",
                      rate: 5,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("should refresh tax lines when the shipping address is switched to a different address id", async () => {
          // cart (beforeEach) has a US/CA address (CA Default Rate). Create a
          // second cart with a US/NY address to obtain a different,
          // tax-different address id.
          const otherCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: {
                  ...shippingAddressData,
                  country_code: "us",
                  province: "NY",
                },
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          // Switch the cart to the other address by id alone (the payload
          // carries no tax-relevant fields), so only the changed address id can
          // trigger the refresh. The referenced address is in a different tax
          // region (NY), so tax lines must be recalculated.
          const updated = await api.post(
            `/store/carts/${cart.id}`,
            { shipping_address: { id: otherCart.shipping_address.id } },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_address: expect.objectContaining({
                province: "NY",
              }),
              items: [
                expect.objectContaining({
                  tax_lines: [
                    expect.objectContaining({
                      description: "NY Default Rate",
                      code: "NYDEFAULT",
                      rate: 6,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("should copy another cart's address with the passed changes, leaving the original untouched", async () => {
          const otherCart = (
            await api.post(
              `/store/carts`,
              {
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: {
                  ...shippingAddressData,
                  country_code: "us",
                  province: "NY",
                },
              },
              storeHeaders
            )
          ).data.cart
          const otherAddressId = otherCart.shipping_address.id

          const updated = (
            await api.post(
              `/store/carts/${cart.id}`,
              {
                shipping_address: { id: otherAddressId, city: "Changed" },
                billing_address: { id: otherAddressId },
              },
              storeHeaders
            )
          ).data.cart

          expect(updated.shipping_address).toEqual(
            expect.objectContaining({
              address_1: shippingAddressData.address_1,
              city: "Changed",
              province: "NY",
            })
          )
          expect(updated.billing_address.city).toEqual(shippingAddressData.city)
          expect(
            new Set([
              otherAddressId,
              updated.shipping_address.id,
              updated.billing_address.id,
            ]).size
          ).toEqual(3)

          const otherCartAfter = (
            await api.get(`/store/carts/${otherCart.id}`, storeHeaders)
          ).data.cart

          expect(otherCartAfter.shipping_address).toEqual(
            otherCart.shipping_address
          )
        })

        it("should not change the shipping address when its id is used for the billing address", async () => {
          const updated = (
            await api.post(
              `/store/carts/${cart.id}`,
              {
                billing_address: {
                  id: cart.shipping_address.id,
                  country_code: "fr",
                },
              },
              storeHeaders
            )
          ).data.cart

          expect(updated.shipping_address).toEqual(cart.shipping_address)
          expect(updated.billing_address.id).not.toEqual(
            cart.shipping_address.id
          )
          expect(updated.billing_address.country_code).toEqual("fr")
        })

        it("should throw when switching to an address id whose country is not within the region", async () => {
          const otherCart = (
            await api.post(
              `/store/carts`,
              {
                sales_channel_id: salesChannel.id,
                region_id: noAutomaticRegion.id,
                shipping_address: { country_code: "dk" },
              },
              storeHeaders
            )
          ).data.cart

          const response = await api
            .post(
              `/store/carts/${cart.id}`,
              { shipping_address: { id: otherCart.shipping_address.id } },
              storeHeaders
            )
            .catch((e) => e.response)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `Country with code dk is not within region ${region.name}`
          )
        })

        it("should not generate tax lines for gift card products", async () => {
          const giftCardProduct = (
            await api.post(
              `/admin/products`,
              {
                title: "Gift Card",
                description: "test",
                status: ProductStatus.PUBLISHED,
                is_giftcard: true,
                options: [
                  {
                    title: "Denomination",
                    values: ["10", "20", "50", "100"],
                  },
                ],
                variants: [
                  {
                    title: "10",
                    sku: "special-shirt",
                    options: {
                      Denomination: "10",
                    },
                    manage_inventory: false,
                    prices: [
                      {
                        amount: 1000,
                        currency_code: "usd",
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          const updated = await api.post(
            `/store/carts/${cart.id}/line-items`,
            { variant_id: giftCardProduct.variants[0].id, quantity: 1 },
            storeHeaders
          )
          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  is_giftcard: false,
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
                expect.objectContaining({
                  is_giftcard: true,
                  tax_lines: [],
                }),
              ]),
            })
          )
        })

        it("should not generate tax lines for gift card products when taxes are recalculated", async () => {
          const giftCardProduct = (
            await api.post(
              `/admin/products`,
              {
                title: "Gift Card",
                description: "test",
                status: ProductStatus.PUBLISHED,
                is_giftcard: true,
                options: [
                  {
                    title: "Denomination",
                    values: ["10", "20", "50", "100"],
                  },
                ],
                variants: [
                  {
                    title: "10",
                    sku: "special-shirt",
                    options: {
                      Denomination: "10",
                    },
                    manage_inventory: false,
                    prices: [
                      {
                        amount: 1000,
                        currency_code: "usd",
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          await api.post(
            `/store/carts/${cart.id}/line-items`,
            { variant_id: giftCardProduct.variants[0].id, quantity: 1 },
            storeHeaders
          )

          // Forces tax recalculation through updateTaxLinesWorkflow, which
          // re-fetches the cart's items before filtering out gift cards.
          const recalculated = await api.post(
            `/store/carts/${cart.id}/taxes?fields=+items.is_giftcard`,
            {},
            storeHeaders
          )

          expect(recalculated.status).toEqual(200)
          expect(recalculated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  is_giftcard: false,
                  tax_lines: [
                    expect.objectContaining({
                      description: "CA Default Rate",
                      code: "CADEFAULT",
                      rate: 5,
                      provider_id: "system",
                    }),
                  ],
                }),
                expect.objectContaining({
                  is_giftcard: true,
                  tax_lines: [],
                }),
              ]),
            })
          )
        })

        it("should refresh the payment collection when recalculating taxes changes the cart total", async () => {
          // Tax-exclusive prices so a rate change moves the cart total
          const [usdPreference] = (
            await api.get(
              `/admin/price-preferences?attribute=currency_code&value=usd`,
              adminHeaders
            )
          ).data.price_preferences
          await api.post(
            `/admin/price-preferences/${usdPreference.id}`,
            { is_tax_inclusive: false },
            adminHeaders
          )

          const taxExclusiveCart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const paymentCollection = (
            await api.post(
              `/store/payment-collections`,
              { cart_id: taxExclusiveCart.id },
              storeHeaders
            )
          ).data.payment_collection
          await api.post(
            `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
            { provider_id: "pp_system_default" },
            storeHeaders
          )
          expect(paymentCollection.amount).toEqual(taxExclusiveCart.total)

          const caTaxRate = (
            await api.get(`/admin/tax-rates?q=CADEFAULT`, adminHeaders)
          ).data.tax_rates.find((rate) => rate.code === "CADEFAULT")
          await api.post(
            `/admin/tax-rates/${caTaxRate.id}`,
            { rate: 10 },
            adminHeaders
          )

          const recalculated = (
            await api.post(
              `/store/carts/${taxExclusiveCart.id}/taxes`,
              {},
              storeHeaders
            )
          ).data.cart
          expect(recalculated.total).not.toEqual(taxExclusiveCart.total)

          const refetched = (
            await api.get(
              `/store/carts/${taxExclusiveCart.id}?fields=total,*payment_collection,*payment_collection.payment_sessions`,
              storeHeaders
            )
          ).data.cart

          expect(refetched.payment_collection.amount).toEqual(refetched.total)
          expect(refetched.payment_collection.payment_sessions).toEqual([])
        })

        it("should keep the tax lines of an item added while taxes are recalculated", async () => {
          const cartModule = appContainer.resolve(Modules.CART)
          const addLineItems = cartModule.addLineItems.bind(cartModule)
          let recalculation

          const addLineItemsSpy = jest
            .spyOn(cartModule, "addLineItems")
            .mockImplementationOnce(async (...args) => {
              recalculation = api
                .post(`/store/carts/${cart.id}/taxes`, {}, storeHeaders)
                .catch((e) => e.response)
              await setTimeout(1000)
              return await addLineItems(...args)
            })

          const added = await api
            .post(
              `/store/carts/${cart.id}/line-items`,
              { variant_id: product.variants[1].id, quantity: 1 },
              storeHeaders
            )
            .catch((e) => e.response)
          const recalculated = await recalculation
          addLineItemsSpy.mockRestore()

          expect(added.status).toEqual(200)
          expect(recalculated.status).toEqual(200)

          const { items } = (
            await api.get(`/store/carts/${cart.id}`, storeHeaders)
          ).data.cart

          expect(items).toHaveLength(2)
          items.forEach((item) => {
            expect(item.tax_lines).toEqual([
              expect.objectContaining({ code: "CADEFAULT", rate: 5 }),
            ])
          })
        })

        it("should not recalculate taxes for a completed cart", async () => {
          await appContainer
            .resolve(Modules.CART)
            .updateCarts(cart.id, { completed_at: new Date() })

          const { response } = await api
            .post(`/store/carts/${cart.id}/taxes`, {}, storeHeaders)
            .catch((e) => e)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `Cart ${cart.id} is already completed.`
          )
        })

        it("should update a cart's region, sales channel, customer data and tax lines", async () => {
          const newSalesChannel = (
            await api.post(
              "/admin/sales-channels",
              { name: "Webshop", description: "channel" },
              adminHeaders
            )
          ).data.sales_channel

          const updated = await api.post(
            `/store/carts/${cart.id}`,
            {
              region_id: noAutomaticRegion.id,
              email: "tony@stark.com",
              sales_channel_id: newSalesChannel.id,
            },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              region: expect.objectContaining({
                id: noAutomaticRegion.id,
                currency_code: "eur",
              }),
              email: "tony@stark.com",
              customer: expect.objectContaining({
                email: "tony@stark.com",
              }),
              sales_channel_id: newSalesChannel.id,
            })
          )
        })

        it("should update tax lines on cart items when region changes", async () => {
          const response = await api.post(
            `/store/carts/${cart.id}`,
            {
              region_id: otherRegion.id,
              shipping_address: {
                country_code: "dk",
              },
            },
            storeHeaders
          )

          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "dkk",
              region_id: otherRegion.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1300,
                  quantity: 1,
                  tax_lines: [
                    // Uses the danish default rate
                    expect.objectContaining({
                      description: "Denmark Default Rate",
                      code: "DK_DEF",
                      rate: 25,
                      provider_id: "system",
                    }),
                  ],
                }),
              ]),
            })
          )
        })

        it("should update region + set shipping address country code to dk when region has only one country", async () => {
          const updated = await api.post(
            `/store/carts/${cart.id}`,
            {
              region_id: otherRegion.id,
            },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "dkk",
              region: expect.objectContaining({
                id: otherRegion.id,
                currency_code: "dkk",
                countries: [expect.objectContaining({ iso_2: "dk" })],
              }),
              shipping_address: expect.objectContaining({
                country_code: "dk",
              }),
            })
          )
        })

        it("should update region + set shipping address to null when region has more than one country", async () => {
          const regionWithMultipleCountries = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "dks",
                currency_code: "dkk",
                countries: ["ae", "no"],
              },
              adminHeaders
            )
          ).data.region

          const updated = await api.post(
            `/store/carts/${cart.id}`,
            { region_id: regionWithMultipleCountries.id },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              currency_code: "dkk",
              region: expect.objectContaining({
                currency_code: "dkk",
                countries: expect.arrayContaining([
                  expect.objectContaining({ iso_2: "ae" }),
                  expect.objectContaining({ iso_2: "no" }),
                ]),
              }),
              shipping_address: null,
            })
          )
        })

        it("should update region and shipping address when country code is within region", async () => {
          const updated = await api.post(
            `/store/carts/${cart.id}`,
            {
              region_id: region.id,
              shipping_address: {
                country_code: "us",
              },
            },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              region: expect.objectContaining({
                id: region.id,
                countries: [expect.objectContaining({ iso_2: "us" })],
              }),
              shipping_address: expect.objectContaining({
                country_code: "us",
              }),
            })
          )
        })

        it("should accept an upper-case shipping address country code within the region", async () => {
          const updated = (
            await api.post(
              `/store/carts/${cart.id}`,
              { shipping_address: { country_code: "US" } },
              storeHeaders
            )
          ).data.cart

          expect(updated.shipping_address.country_code).toEqual("us")
        })

        it("should accept any shipping address country code when the region has no countries", async () => {
          const updated = (
            await api.post(
              `/store/carts/${cart.id}`,
              {
                region_id: noAutomaticRegion.id,
                shipping_address: { country_code: "dk" },
              },
              storeHeaders
            )
          ).data.cart

          expect(updated.region_id).toEqual(noAutomaticRegion.id)
          expect(updated.shipping_address.country_code).toEqual("dk")
        })

        it("should throw when updating shipping address country code when country is not within region", async () => {
          const errResponse = await api
            .post(
              `/store/carts/${cart.id}`,
              {
                shipping_address: {
                  country_code: "dk",
                },
              },
              storeHeaders
            )
            .catch((e) => e)

          expect(errResponse.response.status).toEqual(400)
          expect(errResponse.response.data.message).toEqual(
            `Country with code dk is not within region ${region.name}`
          )
        })

        it("should throw when updating region and shipping address, but shipping address country code is not within region", async () => {
          const errResponse = await api
            .post(
              `/store/carts/${cart.id}`,
              {
                region_id: region.id,
                shipping_address: {
                  country_code: "dk",
                },
              },
              storeHeaders
            )
            .catch((e) => e)

          expect(errResponse.response.status).toEqual(400)
          expect(errResponse.response.data.message).toEqual(
            `Country with code dk is not within region ${region.name}`
          )
        })

        it("should remove tax lines on cart items and shipping methods when country changes and there is no tax region for that country", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "test location" },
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
              `/admin/shipping-profiles`,
              { name: `test-${stockLocation.id}`, type: "default" },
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
                geo_zones: [
                  { type: "country", country_code: "it" },
                  { type: "country", country_code: "us" },
                ],
              },
              adminHeaders
            )
          ).data.fulfillment_set

          await api.post(
            `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
            { add: ["manual_test-provider"] },
            adminHeaders
          )

          const shippingOption = (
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
                prices: [
                  { currency_code: "usd", amount: 1000 },
                  { currency_code: "eur", amount: 1000 },
                  { currency_code: "dkk", amount: 1000 },
                ],
                rules: [],
              },
              adminHeaders
            )
          ).data.shipping_option

          const regionWithoutTax = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "Italy",
                currency_code: "eur",
                countries: ["it"],
              },
              adminHeaders
            )
          ).data.region

          await api.post(
            `/store/carts/${cart.id}`,
            { region_id: regionWithoutTax.id },
            storeHeaders
          )

          await api.post(
            `/store/carts/${cart.id}/shipping-methods`,
            { option_id: shippingOption.id },
            storeHeaders
          )

          const response = await api.post(
            `/store/carts/${cart.id}`,
            { region_id: regionWithoutTax.id },
            storeHeaders
          )

          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "eur",
              region_id: regionWithoutTax.id,
              items: expect.arrayContaining([
                expect.objectContaining({
                  tax_lines: [
                    // Italy has no tax region, so we clear the tax lines
                  ],
                }),
              ]),
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  tax_lines: [
                    // Italy has no tax region, so we clear the tax lines
                  ],
                }),
              ]),
            })
          )
        })

        it("should remove invalid shipping methods", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "test location" },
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
              `/admin/shipping-profiles`,
              { name: `test-${stockLocation.id}`, type: "default" },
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
                geo_zones: [{ type: "country", country_code: "it" }],
              },
              adminHeaders
            )
          ).data.fulfillment_set

          await api.post(
            `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
            { add: ["manual_test-provider"] },
            adminHeaders
          )

          const shippingOption = (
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
                prices: [
                  { currency_code: "usd", amount: 1000 },
                  { currency_code: "eur", amount: 1000 },
                ],
                rules: [
                  {
                    attribute: "enabled_in_store",
                    value: "true",
                    operator: "eq",
                  },
                  {
                    attribute: "is_return",
                    value: "false",
                    operator: "eq",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          const regionWithoutTax = (
            await api.post(
              "/admin/regions",
              {
                payment_providers: ["pp_system_default"],
                name: "Italy",
                currency_code: "eur",
                countries: ["it"],
              },
              adminHeaders
            )
          ).data.region

          await api.post(
            `/store/carts/${cart.id}`,
            { region_id: regionWithoutTax.id },
            storeHeaders
          )

          await api.post(
            `/store/carts/${cart.id}/shipping-methods`,
            { option_id: shippingOption.id },
            storeHeaders
          )

          const updated = await api.post(
            `/store/carts/${cart.id}`,
            { region_id: region.id },
            storeHeaders
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_methods: [],
            })
          )
        })

        it("should update email irregardless of registered customer", async () => {
          const updateEmailWithoutCustomer = await api.post(
            `/store/carts/${cart.id}`,
            { email: "tony@stark.com" },
            storeHeaders
          )

          expect(updateEmailWithoutCustomer.data.cart).toEqual(
            expect.objectContaining({
              email: "tony@stark.com",
              customer: expect.objectContaining({
                email: "tony@stark.com",
              }),
            })
          )

          const updateCartCustomer = await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )

          expect(updateCartCustomer.data.cart).toEqual(
            expect.objectContaining({
              email: "tony@stark-industries.com",
              customer: expect.objectContaining({
                id: customer.id,
                email: "tony@stark-industries.com",
              }),
            })
          )

          const updateEmailWithCustomer = await api.post(
            `/store/carts/${cart.id}`,
            { email: "new@stark.com" },
            storeHeaders
          )

          expect(updateEmailWithCustomer.data.cart).toEqual(
            expect.objectContaining({
              email: "new@stark.com",
              customer: expect.objectContaining({
                id: customer.id,
                email: "tony@stark-industries.com",
              }),
            })
          )
        })

        describe("With promotions", () => {
          it("should only apply promotion on discountable items", async () => {
            const notDiscountableProduct = (
              await api.post(
                "/admin/products",
                {
                  title: "Medusa T-Shirt not discountable",
                  status: ProductStatus.PUBLISHED,
                  handle: "t-shirt-not-discountable",
                  discountable: false,
                  options: [
                    {
                      title: "Size",
                      values: ["S"],
                    },
                  ],
                  variants: [
                    {
                      title: "S",
                      sku: "s-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 1000,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],

                  shipping_profile_id: shippingProfile.id,
                },
                adminHeaders
              )
            ).data.product

            const cartData = {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: shippingAddressData,
              items: [
                { variant_id: product.variants[0].id, quantity: 1 },
                {
                  variant_id: notDiscountableProduct.variants[0].id,
                  quantity: 1,
                },
              ],
              promo_codes: [promotion.code],
            }

            const cart = (
              await api.post(
                `/store/carts?fields=+items.is_discountable,+items.total,+items.discount_total`,
                cartData,
                storeHeaders
              )
            ).data.cart

            expect(cart).toEqual(
              expect.objectContaining({
                discount_subtotal: 100,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    variant_id: product.variants[0].id,
                    is_discountable: true,
                    unit_price: 1500,
                    total: 1395,
                    discount_total: 105,
                    adjustments: [
                      expect.objectContaining({
                        promotion_id: promotion.id,
                        amount: 100,
                      }),
                    ],
                  }),
                  expect.objectContaining({
                    variant_id: notDiscountableProduct.variants[0].id,
                    is_discountable: false,
                    total: 1000,
                    unit_price: 1000,
                    discount_total: 0,
                    adjustments: [],
                  }),
                ]),
              })
            )
          })

          it("should throw an error when adding a promotion that does not exist", async () => {
            const invalidPromoCode = "SOME_INVALID_PROMO_CODE"

            const { response } = await api
              .post(
                `/store/carts/${cart.id}/promotions`,
                { promo_codes: [invalidPromoCode] },
                storeHeaders
              )
              .catch((e) => e)

            expect(response.status).toEqual(400)
            expect(response.data.type).toEqual("invalid_data")
            expect(response.data.message).toEqual(
              `The promotion code ${invalidPromoCode} is invalid`
            )
          })

          it("should remove promotion adjustments when promotion is deleted", async () => {
            const cartBeforeRemovingPromotion = (
              await api.get(`/store/carts/${cart.id}`, storeHeaders)
            ).data.cart

            expect(cartBeforeRemovingPromotion).toEqual(
              expect.objectContaining({
                id: cart.id,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.any(String),
                        code: "PROMOTION_APPLIED",
                        promotion_id: promotion.id,
                        amount: 100,
                      }),
                    ]),
                  }),
                ]),
              })
            )

            await api.delete(`/admin/promotions/${promotion.id}`, adminHeaders)

            const response = await api.post(
              `/store/carts/${cart.id}`,
              {
                email: "test@test.com",
              },
              storeHeaders
            )

            expect(response.status).toEqual(200)
            expect(response.data.cart).toEqual(
              expect.objectContaining({
                id: cart.id,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    adjustments: [],
                  }),
                ]),
              })
            )
          })

          it("should add a 100 USD tax exclusive promotion for a 105 USD tax inclusive item and logically result in a 0 total with tax 5%", async () => {
            const taxExclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_EXCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: false, // Here we apply a tax exclusive promotion to a tax inclusive item in a way that the total SHOULD be 0
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 100,
                    apply_to_quantity: 1,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 105,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              { promo_codes: [taxExclPromotion.code] },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 105,
                discount_subtotal: 100,
                discount_tax_total: 5,
                original_total: 105,
                total: 0, // 105 - 100 tax excl promotion + 5 promotion tax
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxExclPromotion.code,
                        amount: 100,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: "PROMOTION_TAX_EXCLUSIVE",
                    application_method: expect.objectContaining({
                      value: 100,
                    }),
                  }),
                ]),
              })
            )
          })

          it("should add a 105 USD tax inclusive promotion (fixed, across, apply_to_quantity=1) for a 105 USD tax inclusive item and logically result in a 0 total with tax 5%", async () => {
            const taxInclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true, // Here we apply a tax inclusive promotion to a tax inclusive item in a way that the total SHOULD be 0
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 105,
                    apply_to_quantity: 1,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 105,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              { promo_codes: [taxInclPromotion.code] },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 105,
                discount_subtotal: 100,
                discount_tax_total: 5,
                original_total: 105,
                total: 0, // 105 - 100 tax excl promotion + 5 promotion tax
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 105,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: "PROMOTION_TAX_INCLUSIVE",
                    is_tax_inclusive: true,
                    application_method: expect.objectContaining({
                      value: 105,
                    }),
                  }),
                ]),
              })
            )
          })

          it("should add a 105 USD tax inclusive promotion (fixed, across, apply_to_quantity=1) for two 105 USD tax inclusive items and logically result in a 105 total with tax 5%", async () => {
            const taxInclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true, // Here we apply a tax inclusive promotion to a tax inclusive item in a way that the total SHOULD be 0
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 105,
                    apply_to_quantity: 1,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 105,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 2,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              { promo_codes: [taxInclPromotion.code] },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 105,
                discount_subtotal: 100,
                discount_tax_total: 5,
                original_total: 210,
                total: 105, // 210 - 100 tax excl promotion + 5 promotion tax
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 105,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: "PROMOTION_TAX_INCLUSIVE",
                    is_tax_inclusive: true,
                    application_method: expect.objectContaining({
                      value: 105,
                    }),
                  }),
                ]),
              })
            )
          })

          it("should add a 105 USD tax inclusive promotion (fixed, each, max_quantity=2) for two 105 USD tax inclusive items and logically result in a 0 total with tax 5%", async () => {
            const taxInclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true, // Here we apply a tax inclusive promotion to a tax inclusive item in a way that the total SHOULD be 0
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "each",
                    currency_code: "usd",
                    value: 105,
                    max_quantity: 2,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 105,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 2,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              { promo_codes: [taxInclPromotion.code] },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 210,
                discount_subtotal: 200,
                discount_tax_total: 10,
                original_total: 210,
                total: 0, // 210 - 200 tax excl promotion + 10 promotion tax
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 210,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: "PROMOTION_TAX_INCLUSIVE",
                    is_tax_inclusive: true,
                    application_method: expect.objectContaining({
                      value: 105,
                    }),
                  }),
                ]),
              })
            )
          })

          it("should add two tax inclusive promotions (50,100) (fixed, across) for two 105 USD tax inclusive items", async () => {
            const taxInclPromotion50 = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE_50",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true,
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 50,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const taxInclPromotion100 = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE_100",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true,
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 100,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 105,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 2,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              {
                promo_codes: [
                  taxInclPromotion50.code,
                  taxInclPromotion100.code,
                ],
              },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 150,
                original_total: 210,
                total: 60, // 210 - (100 + 50 tax incl promotion)
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion50.code,
                        amount: 50,
                        is_tax_inclusive: true,
                      }),
                      expect.objectContaining({
                        code: taxInclPromotion100.code,
                        amount: 100,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
              })
            )
          })

          it("should verify that reapplying the same promotion code after the cart total has been reduced to zero does not incorrectly remove existing adjustments", async () => {
            const taxInclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true,
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 50,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 50,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              {
                promo_codes: [taxInclPromotion.code],
              },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 50,
                original_total: 50,
                total: 0,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 50,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
              })
            )

            const updatedAgain = await api.post(
              `/store/carts/${cart.id}`,
              {
                promo_codes: [taxInclPromotion.code],
              },
              storeHeaders
            )

            expect(updatedAgain.status).toEqual(200)
            expect(updatedAgain.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 50,
                original_total: 50,
                total: 0,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 50,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
              })
            )
          })

          it("should add a 1500 USD tax inclusive promotion (fixed, across) for 50x 29,95 USD tax inclusive items and logically result in a 0 total with tax 5%", async () => {
            const taxInclPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "PROMOTION_TAX_INCLUSIVE",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: true, // Here we apply a tax inclusive promotion to a tax inclusive item in a way that the total SHOULD be 0
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "across",
                    currency_code: "usd",
                    value: 1500,
                  },
                },
                adminHeaders
              )
            ).data.promotion

            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  description: "test",
                  status: ProductStatus.PUBLISHED,
                  options: [
                    {
                      title: "Size",
                      values: ["S", "M", "L", "XL"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 29.95,
                          currency_code: "usd",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            cart = (
              await api.post(
                `/store/carts/${cart.id}/line-items`,
                {
                  variant_id: product.variants[0].id,
                  quantity: 50,
                },
                storeHeaders
              )
            ).data.cart

            const updated = await api.post(
              `/store/carts/${cart.id}`,
              { promo_codes: [taxInclPromotion.code] },
              storeHeaders
            )

            expect(updated.status).toEqual(200)
            expect(updated.data.cart).toEqual(
              expect.objectContaining({
                discount_total: 1497.5,
                original_total: 1497.5,
                total: 0,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    is_tax_inclusive: true,
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: taxInclPromotion.code,
                        amount: 1497.5,
                        is_tax_inclusive: true,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: "PROMOTION_TAX_INCLUSIVE",
                    is_tax_inclusive: true,
                    application_method: expect.objectContaining({
                      value: 1500,
                    }),
                  }),
                ]),
              })
            )
          })

          it("should apply promotions to multiple quantity of the same product", async () => {
            const product = (
              await api.post(
                `/admin/products`,
                {
                  title: "Product for free",
                  status: ProductStatus.PUBLISHED,
                  description: "test",
                  options: [
                    {
                      title: "Size",
                      values: ["S"],
                    },
                  ],
                  variants: [
                    {
                      title: "S / Black",
                      sku: "special-shirt",
                      options: {
                        Size: "S",
                      },
                      manage_inventory: false,
                      prices: [
                        {
                          amount: 100,
                          currency_code: "eur",
                        },
                      ],
                    },
                  ],
                },
                adminHeaders
              )
            ).data.product

            const sameProductPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "SAME_PRODUCT_PROMOTION",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  is_tax_inclusive: false,
                  is_automatic: true,
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "each",
                    value: 100,
                    max_quantity: 5,
                    currency_code: "eur",
                    target_rules: [
                      {
                        attribute: "items.product_id",
                        operator: "in",
                        values: [product.id],
                      },
                    ],
                  },
                },
                adminHeaders
              )
            ).data.promotion

            cart = (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "eur",
                  sales_channel_id: salesChannel.id,
                  region_id: noAutomaticRegion.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 2 }],
                },
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(cart).toEqual(
              expect.objectContaining({
                discount_total: 200,
                original_total: 200,
                total: 0,
                items: expect.arrayContaining([
                  expect.objectContaining({
                    adjustments: expect.arrayContaining([
                      expect.objectContaining({
                        code: sameProductPromotion.code,
                        amount: 200,
                      }),
                    ]),
                  }),
                ]),
                promotions: expect.arrayContaining([
                  expect.objectContaining({
                    code: sameProductPromotion.code,
                  }),
                ]),
              })
            )
          })

          describe("Percentage promotions", () => {
            it("should apply a percentage promotion to a cart", async () => {
              const percentagePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "PERCENTAGE_PROMOTION",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    application_method: {
                      type: "percentage",
                      target_type: "items",
                      allocation: "each",
                      value: 100,
                      max_quantity: 1,
                      currency_code: "usd",
                      target_rules: [],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: product.variants[0].id, quantity: 1 },
                    ],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              const updated = await api.post(
                `/store/carts/${cart.id}`,
                {
                  promo_codes: [percentagePromotion.code],
                },
                storeHeadersWithCustomer
              )

              expect(updated.status).toEqual(200)
              expect(updated.data.cart).toEqual(
                expect.objectContaining({
                  items: expect.arrayContaining([
                    expect.objectContaining({
                      adjustments: expect.arrayContaining([
                        expect.objectContaining({
                          code: percentagePromotion.code,
                        }),
                      ]),
                    }),
                  ]),
                })
              )
            })

            it("should not apply a percentage promotion to a cart if cart currency is not the same as the promotion currency", async () => {
              const percentagePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "PERCENTAGE_PROMOTION",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    application_method: {
                      type: "percentage",
                      target_type: "items",
                      allocation: "each",
                      value: 100,
                      max_quantity: 1,
                      currency_code: "eur",
                      target_rules: [],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: product.variants[0].id, quantity: 1 },
                    ],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              const updated = await api.post(
                `/store/carts/${cart.id}`,
                {
                  promo_codes: [percentagePromotion.code],
                },
                storeHeadersWithCustomer
              )

              expect(updated.status).toEqual(200)
              expect(updated.data.cart).toEqual(
                expect.objectContaining({
                  items: expect.arrayContaining([
                    expect.objectContaining({
                      adjustments: [],
                    }),
                  ]),
                })
              )
            })
          })

          describe("ONCE allocation promotions", () => {
            it("should apply fixed promotion to lowest priced items first and respect max_quantity across cart", async () => {
              // Create two products with different prices
              const expensiveProduct = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Expensive Product",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["L"] }],
                    variants: [
                      {
                        title: "Large",
                        sku: "expensive-l",
                        options: { Size: "L" },
                        manage_inventory: false,
                        prices: [{ amount: 10000, currency_code: "usd" }], // $100
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const cheapProduct = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Cheap Product",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["M"] }],
                    variants: [
                      {
                        title: "Medium",
                        sku: "cheap-m",
                        options: { Size: "M" },
                        manage_inventory: false,
                        prices: [{ amount: 5000, currency_code: "usd" }], // $50
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const oncePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "ONCE_PROMO_FIXED",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    application_method: {
                      type: "fixed",
                      target_type: "items",
                      allocation: "once",
                      value: 1000, // $10 off
                      max_quantity: 2,
                      currency_code: "usd",
                      target_rules: [],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      {
                        variant_id: expensiveProduct.variants[0].id,
                        quantity: 3,
                      },
                      { variant_id: cheapProduct.variants[0].id, quantity: 5 },
                    ],
                    promo_codes: [oncePromotion.code],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              // Should apply $10 discount twice to the cheap product only (lowest price)
              const cheapItem = cart.items.find(
                (i) => i.variant_id === cheapProduct.variants[0].id
              )
              const expensiveItem = cart.items.find(
                (i) => i.variant_id === expensiveProduct.variants[0].id
              )

              expect(cheapItem.adjustments).toHaveLength(1)
              expect(cheapItem.adjustments[0].amount).toBe(2000) // 2 * $10
              expect(cheapItem.adjustments[0].code).toBe(oncePromotion.code)

              expect(expensiveItem.adjustments).toHaveLength(0)
            })

            it("should distribute promotion across multiple items when max_quantity exceeds first item quantity", async () => {
              const product1 = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Product 1",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["S"] }],
                    variants: [
                      {
                        title: "Small",
                        sku: "prod1-s",
                        options: { Size: "S" },
                        manage_inventory: false,
                        prices: [{ amount: 5000, currency_code: "usd" }], // $50
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const product2 = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Product 2",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["M"] }],
                    variants: [
                      {
                        title: "Medium",
                        sku: "prod2-m",
                        options: { Size: "M" },
                        manage_inventory: false,
                        prices: [{ amount: 6000, currency_code: "usd" }], // $60
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const oncePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "ONCE_PROMO_DISTRIBUTE",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    application_method: {
                      type: "fixed",
                      target_type: "items",
                      allocation: "once",
                      value: 500, // $5 off
                      max_quantity: 4,
                      currency_code: "usd",
                      target_rules: [],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: product1.variants[0].id, quantity: 2 },
                      { variant_id: product2.variants[0].id, quantity: 3 },
                    ],
                    promo_codes: [oncePromotion.code],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              // Should apply: 2 units to product1 ($50), 2 units to product2 ($60)
              const item1 = cart.items.find(
                (i) => i.variant_id === product1.variants[0].id
              )
              const item2 = cart.items.find(
                (i) => i.variant_id === product2.variants[0].id
              )

              expect(item1.adjustments).toHaveLength(1)
              expect(item1.adjustments[0].amount).toBe(1000) // 2 * $5

              expect(item2.adjustments).toHaveLength(1)
              expect(item2.adjustments[0].amount).toBe(1000) // 2 * $5
            })

            it("should apply percentage promotion with once allocation to lowest priced items", async () => {
              const product1 = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Expensive Product",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["L"] }],
                    variants: [
                      {
                        title: "Large",
                        sku: "expensive-prod",
                        options: { Size: "L" },
                        manage_inventory: false,
                        prices: [{ amount: 10000, currency_code: "usd" }], // $100
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const product2 = (
                await api.post(
                  "/admin/products",
                  {
                    title: "Cheap Product",
                    status: ProductStatus.PUBLISHED,
                    options: [{ title: "Size", values: ["S"] }],
                    variants: [
                      {
                        title: "Small",
                        sku: "cheap-prod",
                        options: { Size: "S" },
                        manage_inventory: false,
                        prices: [{ amount: 5000, currency_code: "usd" }], // $50
                      },
                    ],
                    shipping_profile_id: shippingProfile.id,
                  },
                  adminHeaders
                )
              ).data.product

              const oncePromotion = (
                await api.post(
                  `/admin/promotions`,
                  {
                    code: "ONCE_PROMO_PERCENTAGE",
                    type: PromotionType.STANDARD,
                    status: PromotionStatus.ACTIVE,
                    is_automatic: false,
                    application_method: {
                      type: "percentage",
                      target_type: "items",
                      allocation: "once",
                      value: 20, // 20% off
                      max_quantity: 3,
                      currency_code: "usd",
                      target_rules: [],
                    },
                  },
                  adminHeaders
                )
              ).data.promotion

              cart = (
                await api.post(
                  `/store/carts`,
                  {
                    currency_code: "usd",
                    sales_channel_id: salesChannel.id,
                    region_id: region.id,
                    shipping_address: shippingAddressData,
                    items: [
                      { variant_id: product1.variants[0].id, quantity: 5 },
                      { variant_id: product2.variants[0].id, quantity: 4 },
                    ],
                    promo_codes: [oncePromotion.code],
                  },
                  storeHeadersWithCustomer
                )
              ).data.cart

              // Should apply 20% to 3 units of the cheap product
              // Tax-inclusive calculation: (($50 * 1.05) * 3 * 20%) / 1.05 ≈ $28.57 per unit * 3 = ~$2857
              // The promotion inherits tax_inclusive from the cart's currency settings
              const cheapItem = cart.items.find(
                (i) => i.variant_id === product2.variants[0].id
              )
              const expensiveItem = cart.items.find(
                (i) => i.variant_id === product1.variants[0].id
              )

              expect(cheapItem.adjustments).toHaveLength(1)
              // Tax-inclusive: 20% of (3 units * $50 tax-inclusive) accounting for 5% tax
              expect(cheapItem.adjustments[0].amount).toBeCloseTo(2857.14, 0)
              expect(cheapItem.adjustments[0].code).toBe(oncePromotion.code)

              expect(expensiveItem.adjustments).toHaveLength(0)
            })
          })
        })
      })

      describe("POST /store/carts/:id/promotions", () => {
        it("should add promotions and refresh payment collection", async () => {
          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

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

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart
          expect(cart.total).toEqual(1500)
          expect(cart.payment_collection.amount).toEqual(1500)

          const cartAfterPromotion = (
            await api.post(
              `/store/carts/${cart.id}/promotions`,
              { promo_codes: [promotion.code] },
              storeHeaders
            )
          ).data.cart

          expect(cartAfterPromotion).toEqual(
            expect.objectContaining({
              id: cart.id,
              total: 1395,
              discount_total: 105,
              payment_collection: expect.objectContaining({
                amount: 1395,
              }),
              items: expect.arrayContaining([
                expect.objectContaining({
                  adjustments: expect.arrayContaining([
                    expect.objectContaining({
                      code: "PROMOTION_APPLIED",
                      promotion_id: promotion.id,
                      amount: 100,
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("should return promotion_limit_exceeded when promotion has reached its usage limit", async () => {
          const promotionModuleService = appContainer.resolve(Modules.PROMOTION)
          const maxedPromotion = await promotionModuleService.createPromotions({
            code: "MAXED_OUT",
            type: PromotionType.STANDARD,
            status: PromotionStatus.ACTIVE,
            limit: 0,
            application_method: {
              type: "fixed",
              target_type: "items",
              allocation: "across",
              value: 500,
              apply_to_quantity: 1,
              currency_code: "usd",
            },
          })

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const { result } = await updateCartPromotionsWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
              promo_codes: [maxedPromotion.code],
              action: PromotionActions.ADD,
            },
          })

          expect(result.skipped_promo_codes).toEqual([
            { code: "MAXED_OUT", reason: "promotion_limit_exceeded" },
          ])
        })

        it("should return campaign_budget_exceeded when the campaign budget is exhausted", async () => {
          const promotionModuleService = appContainer.resolve(Modules.PROMOTION)

          const campaign = (
            await api.post(
              `/admin/campaigns`,
              {
                name: "Exhausted Campaign",
                campaign_identifier: "exhausted-campaign",
                budget: {
                  type: "usage",
                  limit: 1,
                },
              },
              adminHeaders
            )
          ).data.campaign

          await promotionModuleService.updateCampaigns({
            id: campaign.id,
            budget: { used: 1 },
          })

          const noBudgetPromotion = (
            await api.post(
              `/admin/promotions`,
              {
                code: "NO_BUDGET",
                type: PromotionType.STANDARD,
                status: PromotionStatus.ACTIVE,
                campaign_id: campaign.id,
                application_method: {
                  type: "fixed",
                  target_type: "items",
                  allocation: "across",
                  value: 500,
                  currency_code: "usd",
                  apply_to_quantity: 1,
                },
              },
              adminHeaders
            )
          ).data.promotion

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const { result } = await updateCartPromotionsWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
              promo_codes: [noBudgetPromotion.code],
              action: PromotionActions.ADD,
            },
          })

          expect(result.skipped_promo_codes).toEqual([
            { code: "NO_BUDGET", reason: "campaign_budget_exceeded" },
          ])
        })

        it("should throw when neither cart_id nor cart is provided", async () => {
          const { errors } = await updateCartPromotionsWorkflow(
            appContainer
          ).run({
            input: {
              promo_codes: [promotion.code],
              action: PromotionActions.ADD,
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            expect.objectContaining({
              error: expect.objectContaining({
                message:
                  "Either cart_id or cart must be provided to update the cart's promotions",
              }),
            }),
          ])
        })

        it("should return an empty skipped_promo_codes array when all promotions are applied successfully", async () => {
          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const { result } = await updateCartPromotionsWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
              promo_codes: [promotion.code],
              action: PromotionActions.ADD,
            },
          })

          expect(result.skipped_promo_codes).toEqual([])
        })

        it("should report only skipped codes when mixing valid and limit-exceeded promotions", async () => {
          const promotionModuleService = appContainer.resolve(Modules.PROMOTION)
          const exceededPromotion =
            await promotionModuleService.createPromotions({
              code: "EXCEEDED_50OFF",
              type: PromotionType.STANDARD,
              status: PromotionStatus.ACTIVE,
              limit: 0,
              application_method: {
                type: "fixed",
                target_type: "items",
                allocation: "across",
                value: 500,
                apply_to_quantity: 1,
                currency_code: "usd",
              },
            })

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart

          const { result } = await updateCartPromotionsWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
              promo_codes: [promotion.code, exceededPromotion.code],
              action: PromotionActions.ADD,
            },
          })

          expect(result.skipped_promo_codes).toEqual([
            { code: "EXCEEDED_50OFF", reason: "promotion_limit_exceeded" },
          ])
        })

        describe("with a promotion targeting an individual customer", () => {
          let customerPromotion

          const createCart = async (headers) =>
            (
              await api.post(
                `/store/carts`,
                {
                  currency_code: "usd",
                  sales_channel_id: salesChannel.id,
                  region_id: region.id,
                  shipping_address: shippingAddressData,
                  items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                },
                headers
              )
            ).data.cart

          beforeEach(async () => {
            customerPromotion = (
              await api.post(
                `/admin/promotions`,
                {
                  code: "CUSTOMER_ONLY",
                  type: PromotionType.STANDARD,
                  status: PromotionStatus.ACTIVE,
                  rules: [
                    {
                      attribute: "customer.id",
                      operator: "in",
                      values: [customer.id],
                    },
                  ],
                  application_method: {
                    type: "fixed",
                    target_type: "items",
                    allocation: "each",
                    value: 100,
                    max_quantity: 1,
                    currency_code: "usd",
                  },
                },
                adminHeaders
              )
            ).data.promotion
          })

          it("should apply the promotion to the targeted customer's cart", async () => {
            const customerCart = await createCart(storeHeadersWithCustomer)

            const updatedCart = (
              await api.post(
                `/store/carts/${customerCart.id}/promotions`,
                { promo_codes: [customerPromotion.code] },
                storeHeadersWithCustomer
              )
            ).data.cart

            expect(updatedCart.discount_total).toEqual(105)
            expect(updatedCart.items[0].adjustments).toEqual([
              expect.objectContaining({
                code: "CUSTOMER_ONLY",
                promotion_id: customerPromotion.id,
                amount: 100,
              }),
            ])
          })

          it("should not apply the promotion to another customer's cart", async () => {
            const otherCustomer = await createAuthenticatedCustomer(
              api,
              storeHeaders,
              { email: "pepper@stark-industries.com" }
            )
            const otherHeaders = {
              headers: {
                ...storeHeaders.headers,
                authorization: `Bearer ${otherCustomer.jwt}`,
              },
            }
            const otherCart = await createCart(otherHeaders)

            const updatedCart = (
              await api.post(
                `/store/carts/${otherCart.id}/promotions`,
                { promo_codes: [customerPromotion.code] },
                otherHeaders
              )
            ).data.cart

            expect(updatedCart.discount_total).toEqual(0)
            expect(updatedCart.items[0].adjustments).toEqual([])
          })

          it("should not apply the promotion to a guest cart", async () => {
            const guestCart = await createCart(storeHeaders)

            const updatedCart = (
              await api.post(
                `/store/carts/${guestCart.id}/promotions`,
                { promo_codes: [customerPromotion.code] },
                storeHeaders
              )
            ).data.cart

            expect(updatedCart.discount_total).toEqual(0)
            expect(updatedCart.items[0].adjustments).toEqual([])
          })
        })
      })

      describe("DELETE /store/carts/:id/promotions", () => {
        it("should remove promotions and recalculate payment_collection amount", async () => {
          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                promo_codes: [promotion.code],
              },
              storeHeaders
            )
          ).data.cart

          const paymentCollection = await api
            .post(
              `/store/payment-collections`,
              { cart_id: cart.id },
              storeHeaders
            )
            .then((response) => response.data.payment_collection)

          await api.post(
            `/store/payment-collections/${paymentCollection.id}/payment-sessions`,
            { provider_id: "pp_system_default" },
            storeHeaders
          )

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart

          expect(cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              total: 1395,
              discount_total: 105,
              payment_collection: expect.objectContaining({
                amount: 1395,
              }),
              items: expect.arrayContaining([
                expect.objectContaining({
                  adjustments: expect.arrayContaining([
                    expect.objectContaining({
                      code: "PROMOTION_APPLIED",
                      promotion_id: promotion.id,
                      amount: 100,
                    }),
                  ]),
                }),
              ]),
            })
          )

          const cartAfterDeletion = await api
            .delete(`/store/carts/${cart.id}/promotions`, {
              data: { promo_codes: [promotion.code] },
              ...storeHeaders,
            })
            .then((response) => response.data.cart)

          expect(cartAfterDeletion).toEqual(
            expect.objectContaining({
              id: cart.id,
              total: 1500,
              discount_total: 0,
              payment_collection: expect.objectContaining({
                amount: 1500,
              }),
              items: expect.arrayContaining([
                expect.objectContaining({
                  adjustments: [],
                }),
              ]),
            })
          )
        })
      })

      describe("POST /store/carts/:id/customer", () => {
        beforeEach(async () => {
          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeaders
            )
          ).data.cart
        })

        it("should throw 401 when user is not logged in as a customer", async () => {
          const { response } = await api
            .post(`/store/carts/${cart.id}/customer`, {}, storeHeaders)
            .catch((e) => e)

          expect(response.status).toEqual(401)
        })

        it("should throw error when cart does not exist", async () => {
          const { response } = await api
            .post(
              `/store/carts/does-not-exist/customer`,
              {},
              storeHeadersWithCustomer
            )
            .catch((e) => e)

          expect(response.status).toEqual(404)
          expect(response.data.message).toEqual(
            "Cart id not found: does-not-exist"
          )
        })

        it("should successfully update cart customer when cart is without customer", async () => {
          const updated = await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              email: customer.email,
              customer: expect.objectContaining({
                id: customer.id,
                email: customer.email,
              }),
            })
          )
        })

        it("should successfully update cart customer when cart has a guest customer", async () => {
          const guestEmail = "tony@guest.com"
          const updatedCart = await api.post(
            `/store/carts/${cart.id}`,
            { email: guestEmail },
            storeHeadersWithCustomer
          )

          expect(updatedCart.status).toEqual(200)
          expect(updatedCart.data.cart).toEqual(
            expect.objectContaining({
              email: guestEmail,
              customer: expect.objectContaining({
                email: guestEmail,
              }),
            })
          )

          const updated = await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              email: customer.email,
              customer: expect.objectContaining({
                id: customer.id,
                email: customer.email,
              }),
            })
          )
        })

        it("should successfully update cart customer when customer already owns the cart", async () => {
          const guestEmail = "tony@guest.com"

          await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )

          const updatedCart = await api.post(
            `/store/carts/${cart.id}`,
            { email: guestEmail },
            storeHeadersWithCustomer
          )

          expect(updatedCart.status).toEqual(200)
          expect(updatedCart.data.cart).toEqual(
            expect.objectContaining({
              email: guestEmail,
              customer: expect.objectContaining({
                email: customer.email,
              }),
            })
          )

          const updated = await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )

          expect(updated.status).toEqual(200)
          expect(updated.data.cart).toEqual(
            expect.objectContaining({
              email: guestEmail,
              customer: expect.objectContaining({
                id: customer.id,
                email: customer.email,
              }),
            })
          )
        })
      })

      describe("POST /store/carts/:id/shipping-methods", () => {
        let shippingOption

        beforeEach(async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "test location" },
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
              `/admin/shipping-profiles`,
              { name: `test-${stockLocation.id}`, type: "default" },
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
                geo_zones: [
                  { type: "country", country_code: "it" },
                  { type: "country", country_code: "us" },
                ],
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
                prices: [
                  { currency_code: "usd", amount: 1000 },
                  {
                    currency_code: "usd",
                    amount: 500,
                    rules: [
                      {
                        attribute: "item_total",
                        operator: "gt",
                        value: 3000,
                      },
                    ],
                  },
                ],
                rules: [
                  {
                    attribute: "enabled_in_store",
                    value: "true",
                    operator: "eq",
                  },
                  {
                    attribute: "is_return",
                    value: "false",
                    operator: "eq",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          cart = (
            await api.post(
              `/store/carts?fields=+total`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
              },
              storeHeadersWithCustomer
            )
          ).data.cart
        })

        it("should add shipping method to cart", async () => {
          let response = await api.post(
            `/store/carts/${cart.id}/shipping-methods`,
            { option_id: shippingOption.id },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  shipping_option_id: shippingOption.id,
                  amount: 1000,
                  is_tax_inclusive: true,
                }),
              ]),
            })
          )

          // Total is over the amount 3000 to enable the second pricing rule
          const cart2 = (
            await api.post(
              `/store/carts?fields=+total`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                items: [{ variant_id: product.variants[0].id, quantity: 5 }],
              },
              storeHeadersWithCustomer
            )
          ).data.cart

          response = await api.post(
            `/store/carts/${cart2.id}/shipping-methods`,
            { option_id: shippingOption.id },
            storeHeaders
          )

          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart2.id,
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  shipping_option_id: shippingOption.id,
                  amount: 500,
                  is_tax_inclusive: true,
                }),
              ]),
            })
          )
        })

        it("should add shipping method with tax rate override to cart", async () => {
          const taxRegion = (
            await api.get(`/admin/tax-regions?country_code=us`, adminHeaders)
          ).data.tax_regions[0]

          // Create tax rate override for shipping option
          await api.post(
            `/admin/tax-rates`,
            {
              name: "Shipping Option Override",
              tax_region_id: taxRegion.id,
              rate: 25,
              code: "T25",
              is_combinable: false,
              rules: [
                {
                  reference: "shipping_option",
                  reference_id: shippingOption.id,
                },
              ],
              is_default: false,
            },
            adminHeaders
          )

          const response = await api.post(
            `/store/carts/${cart.id}/shipping-methods`,
            { option_id: shippingOption.id },
            storeHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.cart).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_methods: expect.arrayContaining([
                expect.objectContaining({
                  shipping_option_id: shippingOption.id,
                  amount: 1000,
                  is_tax_inclusive: true,
                  tax_lines: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.any(String),
                      description: "Shipping Option Override",
                      code: "T25",
                      rate: 25,
                      provider_id: "system",
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("should throw when prices are not setup for shipping option", async () => {
          // Use the eur region so the cart currency matches its region, while
          // the shipping option (priced only in usd) still has no price in the
          // cart's currency.
          cart = (
            await api.post(
              `/store/carts?fields=+total`,
              {
                currency_code: "eur",
                sales_channel_id: salesChannel.id,
                region_id: noAutomaticRegion.id,
                items: [{ variant_id: product.variants[0].id, quantity: 5 }],
              },
              storeHeadersWithCustomer
            )
          ).data.cart

          const { response } = await api
            .post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: shippingOption.id },
              storeHeaders
            )
            .catch((e) => e)

          expect(response.data).toEqual({
            type: "invalid_data",
            message: `Shipping options with IDs ${shippingOption.id} do not have a price`,
          })
        })

        it("should throw when shipping option id is not found", async () => {
          const { response } = await api
            .post(
              `/store/carts/${cart.id}/shipping-methods`,
              { option_id: "does-not-exist" },
              storeHeaders
            )
            .catch((e) => e)

          expect(response.status).toEqual(400)
          expect(response.data).toEqual({
            type: "invalid_data",
            message: "Shipping Options are invalid for cart.",
          })
        })
      })

      describe("refreshCartItemsWorkflow afterPromotionsApplied hook", () => {
        const CUSTOM_PRICING_CODE = "CUSTOM_PRICING"
        let hookCalls: any[]

        const createCartWithPromotion = async () =>
          (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
                region_id: region.id,
                shipping_address: shippingAddressData,
                items: [{ variant_id: product.variants[0].id, quantity: 1 }],
                promo_codes: [promotion.code],
              },
              storeHeaders
            )
          ).data.cart

        const recordCalls = () => {
          afterPromotionsAppliedHandler = ({ cart }) => {
            hookCalls.push(cart)
          }
        }

        // Recreates one custom adjustment per line on every refresh and keeps a
        // breakdown on the line metadata, the way a pricing plugin would.
        const applyCustomPricing = () => {
          afterPromotionsAppliedHandler = async ({ cart }, { container }) => {
            const cartModule = container.resolve(Modules.CART)

            await cartModule.addLineItemAdjustments(
              cart.items.map((item) => ({
                item_id: item.id,
                code: CUSTOM_PRICING_CODE,
                amount: 200,
              }))
            )

            await cartModule.updateLineItems(
              cart.items.map((item) => ({
                id: item.id,
                metadata: { pricing_breakdown: { custom: 200 } },
              }))
            )
          }
        }

        beforeEach(() => {
          hookCalls = []
        })

        afterEach(() => {
          afterPromotionsAppliedHandler = undefined
        })

        it("runs once the cart has its promotion adjustments and tax lines", async () => {
          const cart = await createCartWithPromotion()
          recordCalls()

          await api.post(
            `/store/carts/${cart.id}/line-items`,
            { variant_id: product.variants[1].id, quantity: 2 },
            storeHeaders
          )

          expect(hookCalls).toHaveLength(1)
          const hookCart = hookCalls[0]
          expect(hookCart.id).toEqual(cart.id)
          expect(hookCart.items).toHaveLength(2)
          for (const item of hookCart.items) {
            expect(item.adjustments).toEqual([
              expect.objectContaining({
                code: promotion.code,
                promotion_id: promotion.id,
              }),
            ])
            expect(item.tax_lines).toEqual([
              expect.objectContaining({ code: "CADEFAULT", rate: 5 }),
            ])
          }
        })

        it("runs on add, update and delete line, cart update and customer transfer", async () => {
          const cart = await createCartWithPromotion()
          recordCalls()

          const added = (
            await api.post(
              `/store/carts/${cart.id}/line-items`,
              { variant_id: product.variants[1].id, quantity: 1 },
              storeHeaders
            )
          ).data.cart
          expect(hookCalls).toHaveLength(1)

          const addedItem = added.items.find(
            (item) => item.variant_id === product.variants[1].id
          )

          await api.post(
            `/store/carts/${cart.id}/line-items/${addedItem.id}`,
            { quantity: 3 },
            storeHeaders
          )
          expect(hookCalls).toHaveLength(2)

          await api.delete(
            `/store/carts/${cart.id}/line-items/${addedItem.id}`,
            storeHeaders
          )
          expect(hookCalls).toHaveLength(3)

          await api.post(
            `/store/carts/${cart.id}`,
            { email: "changed@example.com" },
            storeHeaders
          )
          expect(hookCalls).toHaveLength(4)

          await api.post(
            `/store/carts/${cart.id}/customer`,
            {},
            storeHeadersWithCustomer
          )
          expect(hookCalls.length).toBeGreaterThanOrEqual(5)
          expect(hookCalls[hookCalls.length - 1].customer).toEqual(
            expect.objectContaining({ id: customer.id })
          )
        })

        it("keeps the hook's changes in the totals, tax and payment collection", async () => {
          const cart = await createCartWithPromotion()
          applyCustomPricing()

          await api.post(
            `/store/payment-collections`,
            { cart_id: cart.id },
            storeHeaders
          )

          await api.post(
            `/store/carts/${cart.id}/line-items/${cart.items[0].id}`,
            { quantity: 2 },
            storeHeaders
          )

          const updated = (
            await api.get(
              `/store/carts/${cart.id}?fields=+payment_collection.amount`,
              storeHeaders
            )
          ).data.cart

          expect(updated.items).toHaveLength(1)
          expect(updated.items[0].adjustments).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ code: promotion.code, amount: 100 }),
              expect.objectContaining({
                code: CUSTOM_PRICING_CODE,
                amount: 200,
              }),
            ])
          )
          // USD prices include 5% tax: 2 x 1500 = 3000, so 2857.14 before tax.
          // Minus 100 promotion (max quantity 1) and 200 custom pricing = 2557.14,
          // plus 5% tax = 127.86, for a total of 2685.
          expect(updated.discount_subtotal).toEqual(300)
          expect(updated.tax_total).toBeCloseTo(127.86)
          expect(updated.total).toEqual(2685)
          expect(updated.payment_collection.amount).toEqual(2685)
        })

        it("keeps the breakdown on the line across the next refresh", async () => {
          const cart = await createCartWithPromotion()
          applyCustomPricing()

          await api.post(
            `/store/carts/${cart.id}/line-items/${cart.items[0].id}`,
            { quantity: 2 },
            storeHeaders
          )

          await api.post(
            `/store/carts/${cart.id}/line-items/${cart.items[0].id}`,
            { quantity: 3 },
            storeHeaders
          )

          const updated = (
            await api.get(`/store/carts/${cart.id}`, storeHeaders)
          ).data.cart

          const customAdjustments = updated.items[0].adjustments.filter(
            (adjustment) => adjustment.code === CUSTOM_PRICING_CODE
          )
          expect(customAdjustments).toHaveLength(1)
          expect(updated.items[0].metadata).toEqual({
            pricing_breakdown: { custom: 200 },
          })
        })

        it("doesn't run when promotion codes change, which removes the hook's adjustments that have a code", async () => {
          const cart = await createCartWithPromotion()
          applyCustomPricing()

          await api.post(
            `/store/carts/${cart.id}/line-items/${cart.items[0].id}`,
            { quantity: 2 },
            storeHeaders
          )

          const applyPricing = afterPromotionsAppliedHandler!
          let calls = 0
          afterPromotionsAppliedHandler = async (input, context) => {
            calls++
            await applyPricing(input, context)
          }

          const updated = (
            await api.post(
              `/store/carts/${cart.id}/promotions`,
              { promo_codes: [promotion.code] },
              storeHeaders
            )
          ).data.cart

          expect(calls).toEqual(0)
          expect(
            updated.items[0].adjustments.filter(
              (adjustment) => adjustment.code === CUSTOM_PRICING_CODE
            )
          ).toEqual([])
        })

        it("rejects the cart change when the hook throws", async () => {
          const cart = await createCartWithPromotion()
          afterPromotionsAppliedHandler = () => {
            throw new MedusaError(
              MedusaError.Types.NOT_ALLOWED,
              "No price available for this customer"
            )
          }

          const { response } = await api
            .post(
              `/store/carts/${cart.id}/line-items`,
              { variant_id: product.variants[1].id, quantity: 1 },
              storeHeaders
            )
            .catch((e) => e)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            "No price available for this customer"
          )

          afterPromotionsAppliedHandler = undefined

          const unchanged = (
            await api.get(`/store/carts/${cart.id}`, storeHeaders)
          ).data.cart
          expect(unchanged.items).toHaveLength(1)
          expect(unchanged.items[0].variant_id).toEqual(product.variants[0].id)
        })
      })
    })

    describe("workflows", () => {
      it("updateCartsStep - should not call listCarts when data is empty", async () => {
        const cartService = appContainer.resolve(Modules.CART)
        const listCartsSpy = jest.spyOn(cartService, "listCarts")

        const workflow = createWorkflow("test-workflow", () => {
          return new WorkflowResponse(updateCartsStep([]))
        })
        await appContainer
          .resolve(Modules.WORKFLOW_ENGINE)
          .registerWorkflows?.([workflow])

        const { result } = await workflow(appContainer).run({
          input: [],
        })

        expect(result).toEqual([])
        expect(listCartsSpy).not.toHaveBeenCalled()

        listCartsSpy.mockRestore()
      })
    })
  },
})
