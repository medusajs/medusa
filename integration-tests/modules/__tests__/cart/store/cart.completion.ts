import {
  addToCartWorkflow,
  beginOrderEditOrderWorkflow,
  compensatePaymentIfNeededStep,
  completeCartWorkflow,
  confirmOrderEditRequestWorkflow,
  createCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
  getOrderDetailWorkflow,
  listShippingOptionsForCartWorkflow,
  orderEditAddNewItemWorkflow,
  processPaymentWorkflow,
} from "@medusajs/core-flows"
import {
  createStep,
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ICartModuleService,
  ICustomerModuleService,
  IEventBusModuleService,
  IFulfillmentModuleService,
  IInventoryService,
  IPaymentModuleService,
  IPricingModuleService,
  IProductModuleService,
  IRegionModuleService,
  ISalesChannelModuleService,
  IStockLocationService,
  Message,
} from "@medusajs/types"
import {
  ContainerRegistrationKeys,
  Modules,
  PaymentCollectionStatus,
  ProductStatus,
  remoteQueryObjectFromString,
  TransactionStepState,
} from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { linkRegionPaymentProviders } from "../../../../helpers/link-region-payment-providers"
import { seedStorefrontDefaults } from "../../../../helpers/seed-storefront-defaults"
import { createAuthenticatedCustomer } from "../../../helpers/create-authenticated-customer"

jest.setTimeout(200000)

const env = {}

medusaIntegrationTestRunner({
  env,
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    describe("Carts workflows", () => {
      let appContainer
      let cartModuleService: ICartModuleService
      let regionModuleService: IRegionModuleService
      let scModuleService: ISalesChannelModuleService
      let customerModule: ICustomerModuleService
      let productModule: IProductModuleService
      let pricingModule: IPricingModuleService
      let paymentModule: IPaymentModuleService
      let stockLocationModule: IStockLocationService
      let inventoryModule: IInventoryService
      let fulfillmentModule: IFulfillmentModuleService
      let remoteLink, remoteQuery, query
      let storeHeaders
      let salesChannel
      let defaultRegion
      let customer, storeHeadersWithCustomer
      let setPricingContextHook: any
      let eventBus: IEventBusModuleService

      beforeAll(async () => {
        appContainer = getContainer()
        cartModuleService = appContainer.resolve(Modules.CART)
        regionModuleService = appContainer.resolve(Modules.REGION)
        scModuleService = appContainer.resolve(Modules.SALES_CHANNEL)
        customerModule = appContainer.resolve(Modules.CUSTOMER)
        productModule = appContainer.resolve(Modules.PRODUCT)
        pricingModule = appContainer.resolve(Modules.PRICING)
        paymentModule = appContainer.resolve(Modules.PAYMENT)
        eventBus = appContainer.resolve(Modules.EVENT_BUS)
        fulfillmentModule = appContainer.resolve(Modules.FULFILLMENT)
        inventoryModule = appContainer.resolve(Modules.INVENTORY)
        stockLocationModule = appContainer.resolve(Modules.STOCK_LOCATION)
        remoteLink = appContainer.resolve(ContainerRegistrationKeys.REMOTE_LINK)
        remoteQuery = appContainer.resolve(
          ContainerRegistrationKeys.REMOTE_QUERY
        )
        query = appContainer.resolve(ContainerRegistrationKeys.QUERY)

        createCartWorkflow.hooks.setPricingContext(
          (input) => {
            if (setPricingContextHook) {
              return setPricingContextHook(input)
            }
          },
          () => {}
        )
        addToCartWorkflow.hooks.setPricingContext(
          (input) => {
            if (setPricingContextHook) {
              return setPricingContextHook(input)
            }
          },
          () => {}
        )
        listShippingOptionsForCartWorkflow.hooks.setPricingContext(
          (input) => {
            if (setPricingContextHook) {
              return setPricingContextHook(input)
            }
          },
          () => {}
        )
      })

      beforeAll(async () => {
        const publishableKey = await generatePublishableKey(appContainer)
        storeHeaders = generateStoreHeaders({ publishableKey })
        await createAdminUser(dbConnection, adminHeaders, appContainer)

        const result = await createAuthenticatedCustomer(api, storeHeaders, {
          first_name: "tony",
          last_name: "stark",
          email: "tony@test-industries.com",
        })

        customer = result.customer
        storeHeadersWithCustomer = {
          headers: {
            ...storeHeaders.headers,
            authorization: `Bearer ${result.jwt}`,
          },
        }

        const { region } = await seedStorefrontDefaults(appContainer, "dkk")

        defaultRegion = region

        salesChannel = (
          await api.post(
            "/admin/sales-channels",
            { name: "test sales channel", description: "channel" },
            adminHeaders
          )
        ).data.sales_channel

        await dbUtils.snapshot()
      })

      describe("CompleteCartWorkflow", () => {
        it("should complete cart with custom item", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

          await linkRegionPaymentProviders(appContainer, region.id)

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: region.id,
          })

          await remoteLink.create([
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code", "sales_channel_id"],
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  title: "Test item",
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  requires_shipping: false,
                  is_discountable: false,
                  is_tax_inclusive: false,
                  unit_price: 3000,
                  metadata: {
                    foo: "bar",
                  },
                  quantity: 1,
                },
                {
                  title: "zero price item",
                  subtitle: "zero price item",
                  thumbnail: "some-url",
                  requires_shipping: false,
                  is_discountable: false,
                  is_tax_inclusive: false,
                  unit_price: 0,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [paymentCollection] =
            await paymentModule.listPaymentCollections({})

          await createPaymentSessionsWorkflow(appContainer).run({
            input: {
              payment_collection_id: paymentCollection.id,
              provider_id: "pp_system_default",
              context: {},
              data: {},
            },
          })

          await completeCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
            },
          })

          const { data } = await query.graph({
            entity: "cart",
            filters: {
              id: cart.id,
            },
            fields: ["id", "currency_code", "completed_at", "items.*"],
          })

          expect(data[0]).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              completed_at: expect.any(Date),
              items: [
                {
                  cart_id: cart.id,
                  compare_at_unit_price: null,
                  created_at: expect.any(Date),
                  deleted_at: null,
                  id: expect.any(String),
                  is_discountable: false,
                  is_giftcard: false,
                  is_tax_inclusive: false,
                  is_custom_price: true,
                  metadata: {
                    foo: "bar",
                  },
                  product_collection: null,
                  product_description: null,
                  product_handle: null,
                  product_id: null,
                  product_subtitle: null,
                  product_title: null,
                  product_type: null,
                  product_type_id: null,
                  quantity: 1,
                  raw_compare_at_unit_price: null,
                  raw_unit_price: {
                    precision: 20,
                    value: "3000",
                  },
                  requires_shipping: false,
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  title: "Test item",
                  unit_price: 3000,
                  updated_at: expect.any(Date),
                  variant_barcode: null,
                  variant_id: null,
                  variant_option_values: null,
                  variant_sku: null,
                  variant_title: null,
                },
                expect.objectContaining({
                  title: "zero price item",
                  subtitle: "zero price item",
                  is_custom_price: true,
                  unit_price: 0,
                }),
              ],
            })
          )
        })

        it("should carry is_custom_price over to the order's line items", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

          await linkRegionPaymentProviders(appContainer, region.id)

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: region.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  title: "Custom price item",
                  requires_shipping: false,
                  unit_price: 1500,
                  quantity: 1,
                },
                {
                  variant_id: product.variants[0].id,
                  requires_shipping: false,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [paymentCollection] =
            await paymentModule.listPaymentCollections({})

          await createPaymentSessionsWorkflow(appContainer).run({
            input: {
              payment_collection_id: paymentCollection.id,
              provider_id: "pp_system_default",
              context: {},
              data: {},
            },
          })

          const { result: order } = await completeCartWorkflow(
            appContainer
          ).run({
            input: {
              id: cart.id,
            },
          })

          const { data } = await query.graph({
            entity: "order",
            filters: {
              id: order.id,
            },
            fields: ["id", "items.*"],
          })

          expect(data[0].items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "Custom price item",
                unit_price: 1500,
                is_custom_price: true,
              }),
              expect.objectContaining({
                title: "Test product",
                unit_price: 3000,
                is_custom_price: false,
              }),
            ])
          )
        })

        it("should complete cart reserving inventory from available locations", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const location2 = await stockLocationModule.createStockLocations({
            name: "Side Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                },
              ],
            },
          ])

          const inventoryItem = await inventoryModule.createInventoryItems({
            sku: "inv-1234",
          })

          await inventoryModule.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: location.id,
              stocked_quantity: 1,
              reserved_quantity: 0,
            },
          ])

          await inventoryModule.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: location2.id,
              stocked_quantity: 1,
              reserved_quantity: 0,
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            is_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location2.id,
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

          // complete 2 carts
          for (let i = 1; i <= 2; i++) {
            const cart = await cartModuleService.createCarts({
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
            })

            await addToCartWorkflow(appContainer).run({
              input: {
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                    requires_shipping: false,
                  },
                ],
                cart_id: cart.id,
              },
            })

            await createPaymentCollectionForCartWorkflow(appContainer).run({
              input: {
                cart_id: cart.id,
              },
            })

            const [payCol] = await remoteQuery(
              remoteQueryObjectFromString({
                entryPoint: "cart_payment_collection",
                variables: { filters: { cart_id: cart.id } },
                fields: ["payment_collection_id"],
              })
            )

            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

            await completeCartWorkflow(appContainer).run({
              input: {
                id: cart.id,
              },
            })
          }

          const reservations = await api.get(
            `/admin/reservations`,
            adminHeaders
          )

          const locations = reservations.data.reservations.map(
            (r) => r.location_id
          )

          expect(locations).toEqual(
            expect.arrayContaining([location.id, location2.id])
          )
        })

        it("should complete cart when payment webhook is called first and payment has auto-capture on", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            has_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          // create cart
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          // payment webhook is triggered before complete cart workflow
          await processPaymentWorkflow(appContainer).run({
            input: {
              action: "captured",
              data: {
                session_id: paymentSession.id,
                amount: 3000,
              },
            },
          })

          // call complete cart workflow after
          const { result: order } = await completeCartWorkflow(
            appContainer
          ).run({
            input: {
              id: cart.id,
            },
          })

          const { result: fullOrder } = await getOrderDetailWorkflow(
            appContainer
          ).run({
            input: {
              fields: ["*"],
              order_id: order.id,
            },
          })

          expect(fullOrder.payment_status).toBe("captured")
          expect(fullOrder.payment_collections[0].authorized_amount).toBe(3000)
          expect(fullOrder.payment_collections[0].captured_amount).toBe(3000)
          expect(fullOrder.payment_collections[0].status).toBe("completed")
        })

        it("should refund payment when payment webhook is called first and payment has auto-capture on but the completion fails", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            is_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          // create cart
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          let validateHook: Function | undefined = () => {
            throw new Error("cart complete failed")
          }
          completeCartWorkflow.hooks.validate(() => {
            if (validateHook) {
              validateHook()
            }
          })

          // payment webhook is triggered before complete cart workflow
          await processPaymentWorkflow(appContainer).run({
            input: {
              action: "captured",
              data: {
                session_id: paymentSession.id,
                amount: 3000,
              },
            },
          })

          validateHook = undefined

          const paymentCollectionQuery = await query.graph({
            entity: "payment_collection",
            filters: {
              id: paymentSession.payment_collection_id,
            },
            fields: [
              "*",
              "payment_sessions.*",
              "payments.*",
              "payments.captures.*",
              "payments.refunds.*",
            ],
          })

          // expects the payment to be refunded and a new payment session to be created
          expect(paymentCollectionQuery.data[0].payments[0]).toEqual(
            expect.objectContaining({
              amount: 3000,
              payment_session_id: paymentSession.id,
              refunds: [
                expect.objectContaining({
                  note: "Refunded due to cart completion failure",
                  amount: 3000,
                }),
              ],
              captures: [
                expect.objectContaining({
                  amount: 3000,
                }),
              ],
            })
          )

          const sessions = paymentCollectionQuery.data[0].payment_sessions
          expect(sessions).toHaveLength(1)

          expect(sessions[0].id).toBeDefined()
          expect(sessions[0].id).not.toBe(paymentSession.id)
          expect(sessions[0].status).toBe("pending")
        })

        it("should NOT refund payment when a stale compensation runs against a payment session whose cart already has a placed order", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            is_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: { cart_id: cart.id },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          // Webhook-captures payment. processPaymentWorkflow internally
          // triggers completeCartWorkflow on a successful capture, so this
          // single call both captures AND places the order. This is the
          // "later attempt succeeded" leg of the race.
          await processPaymentWorkflow(appContainer).run({
            input: {
              action: "captured",
              data: {
                session_id: paymentSession.id,
                amount: 3000,
              },
            },
          })

          const { data: orderCartLinks } = await query.graph({
            entity: "order_cart",
            fields: ["order_id"],
            filters: { cart_id: cart.id },
          })
          expect(orderCartLinks[0]?.order_id).toBeDefined()

          // Now simulate a late-arriving compensation from a prior FAILED
          // completeCartWorkflow that captured the same payment_session_id
          // before failing. We build a minimal workflow that registers the
          // step and then forces a failure so its compensation closure runs.
          const forceFailStep = createStep("force-fail-step", async () => {
            throw new Error("force compensation")
          })

          const staleCompensationWorkflow = createWorkflow(
            "test-stale-compensate-payment-if-needed",
            (input: WorkflowData<{ payment_session_id: string }>) => {
              compensatePaymentIfNeededStep({
                payment_session_id: input.payment_session_id,
              })
              forceFailStep()
            }
          )
          await appContainer
            .resolve(Modules.WORKFLOW_ENGINE)
            .registerWorkflows([staleCompensationWorkflow])

          const staleRun = await staleCompensationWorkflow(appContainer).run({
            input: { payment_session_id: paymentSession.id },
            throwOnError: false,
          })

          // The workflow must have failed (so its compensation chain ran)
          expect(staleRun.errors?.length ?? 0).toBeGreaterThan(0)

          const paymentCollectionQuery = await query.graph({
            entity: "payment_collection",
            filters: { id: paymentSession.payment_collection_id },
            fields: [
              "*",
              "payment_sessions.*",
              "payments.*",
              "payments.captures.*",
              "payments.refunds.*",
            ],
          })

          const paymentCollectionRow = paymentCollectionQuery.data[0]
          const payment = paymentCollectionRow.payments[0]

          // The payment must remain captured against the placed order; the
          // stale compensation must not have refunded it.
          expect(payment).toEqual(
            expect.objectContaining({
              amount: 3000,
              captures: [expect.objectContaining({ amount: 3000 })],
              refunds: [],
            })
          )

          // No new (pending) payment session should have been created either.
          const sessions = paymentCollectionRow.payment_sessions
          expect(sessions).toHaveLength(1)
          expect(sessions[0].id).toBe(paymentSession.id)
        })

        it("should complete cart when payment webhook and storefront are called in simultaneously", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            has_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          // create cart
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          const [{ result: order }] = await Promise.all([
            completeCartWorkflow(appContainer).run({
              input: {
                id: cart.id,
              },
            }),
            processPaymentWorkflow(appContainer).run({
              input: {
                action: "captured",
                data: {
                  session_id: paymentSession.id,
                  amount: 3000,
                },
              },
            }),
          ])

          await new Promise((resolve) => setTimeout(resolve, 100))

          const { result: fullOrder } = await getOrderDetailWorkflow(
            appContainer
          ).run({
            input: {
              fields: ["*"],
              order_id: order.id,
            },
          })

          expect(fullOrder.payment_status).toBe("captured")
          expect(fullOrder.payment_collections[0].authorized_amount).toBe(3000)
          expect(fullOrder.payment_collections[0].captured_amount).toBe(3000)
          expect(fullOrder.payment_collections[0].status).toBe("completed")
        })

        it("should clear events when complete cart fails after emitting events", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

          await linkRegionPaymentProviders(appContainer, region.id)

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: region.id,
          })

          await remoteLink.create([
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code", "sales_channel_id"],
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  title: "Test item",
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  requires_shipping: false,
                  is_discountable: false,
                  is_tax_inclusive: false,
                  unit_price: 3000,
                  metadata: {
                    foo: "bar",
                  },
                  quantity: 1,
                },
                {
                  title: "zero price item",
                  subtitle: "zero price item",
                  thumbnail: "some-url",
                  requires_shipping: false,
                  is_discountable: false,
                  is_tax_inclusive: false,
                  unit_price: 0,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [paymentCollection] =
            await paymentModule.listPaymentCollections({})

          await createPaymentSessionsWorkflow(appContainer).run({
            input: {
              payment_collection_id: paymentCollection.id,
              provider_id: "pp_system_default",
              context: {},
              data: {},
            },
          })

          let eventGroupId!: string

          // Grouped events reach subscribers only once the workflow that
          // emitted them succeeds.
          const placed: unknown[] = []
          eventBus.subscribe("order.placed", async (event) => {
            placed.push(event)
          })

          const emitted = jest.spyOn(eventBus, "emit")
          const messagesOfGroup = (spy: jest.SpyInstance) =>
            spy.mock.calls
              .flatMap(([data]) => (Array.isArray(data) ? data : [data]))
              .filter(
                (message: Message) =>
                  message?.metadata?.eventGroupId === eventGroupId
              )

          const failStep = createStep("throw", async (_, context) => {
            eventGroupId = context.eventGroupId!

            throw new Error(
              `Failed to do something before ending complete cart workflow`
            )
          })
          const failingWorkflow = createWorkflow(
            "test-complete-cart-then-fail",
            (input: WorkflowData<{ id: string }>) => {
              const result = completeCartWorkflow.runAsStep({ input })
              failStep(result)
              return new WorkflowResponse(result)
            }
          )
          await appContainer
            .resolve(Modules.WORKFLOW_ENGINE)
            .registerWorkflows([failingWorkflow])

          const { errors } = await failingWorkflow(appContainer).run({
            input: {
              id: cart.id,
            },
            throwOnError: false,
          })

          expect(
            messagesOfGroup(emitted).some(
              (message: Message) => message.name === "order.placed"
            )
          ).toBe(true)
          await new Promise((resolve) => setTimeout(resolve, 200))
          expect(placed).toHaveLength(0) // events have been compensated
          emitted.mockRestore()

          expect(errors[0].error.message).toBe(
            "Failed to do something before ending complete cart workflow"
          )
        })

        it("should avoid completing cart when order already exists", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            has_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          // create cart
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          await createPaymentSessionsWorkflow(appContainer).run({
            input: {
              payment_collection_id: payCol.payment_collection_id,
              provider_id: "pp_system_default",
              context: {},
              data: {},
            },
          })

          const {
            result: { id: orderId },
          } = await completeCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
            },
          })

          await beginOrderEditOrderWorkflow(appContainer).run({
            input: {
              order_id: orderId,
            },
          })
          await orderEditAddNewItemWorkflow(appContainer).run({
            input: {
              order_id: orderId,
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
          })
          await confirmOrderEditRequestWorkflow(appContainer).run({
            input: { order_id: orderId },
          })

          const orderPaymentCollections = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "order_payment_collection",
              variables: { filters: { order_id: orderId } },
              fields: ["payment_collection_id"],
            })
          )

          const [pendingPaymentCollection] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "payment_collection",
              variables: {
                filters: {
                  id: orderPaymentCollections.map(
                    (orderPayCol) => orderPayCol.payment_collection_id
                  ),
                  status: PaymentCollectionStatus.NOT_PAID,
                },
              },
              fields: ["id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: pendingPaymentCollection.id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          const workflow = processPaymentWorkflow(appContainer)

          const { transaction } = await workflow.run({
            input: {
              action: "captured",
              data: {
                session_id: paymentSession.id,
                amount: 3000,
              },
            },
          })

          const completeCartStep = Object.values(
            transaction.getFlow().steps
          ).find(
            (step) =>
              step.definition.action === "complete-cart-after-payment-step"
          )
          const completeCartCalled =
            completeCartStep?.invoke.state === TransactionStepState.DONE
          expect(completeCartCalled).toBe(false)
        })

        it("should NOT complete a cart when the payment webhook carries no session_id", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Test variant",
                  manage_inventory: false,
                },
              ],
            },
          ])

          const priceSet = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await pricingModule.createPricePreferences({
            attribute: "currency_code",
            value: "usd",
            has_tax_inclusive: true,
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: location.id,
              },
            },
          ])

          // A completable cart with a payment session, but no order yet. This
          // mimics an unrelated, open cart that a foreign/sessionless webhook
          // must never touch.
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  requires_shipping: false,
                },
              ],
              cart_id: cart.id,
            },
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
          })

          const [payCol] = await remoteQuery(
            remoteQueryObjectFromString({
              entryPoint: "cart_payment_collection",
              variables: { filters: { cart_id: cart.id } },
              fields: ["payment_collection_id"],
            })
          )

          const { result: paymentSession } =
            await createPaymentSessionsWorkflow(appContainer).run({
              input: {
                payment_collection_id: payCol.payment_collection_id,
                provider_id: "pp_system_default",
                context: {},
                data: {},
              },
            })

          // Authorize the session so a Payment exists for this cart. This makes
          // the sessionless webhook resolve down the capture -> completion path
          // (rather than the autocapture path), faithfully reproducing the
          // cross-tenant incident where an unrelated cart was completed.
          await paymentModule.authorizePaymentSession(paymentSession.id, {})

          const workflow = processPaymentWorkflow(appContainer)

          // A webhook whose payment intent has no Medusa session_id (e.g. an
          // event from a co-tenant store sharing the same provider account).
          const { transaction } = await workflow.run({
            input: {
              action: "captured",
              data: {
                session_id: undefined,
                amount: 3000,
              },
            },
          })

          const completeCartStep = Object.values(
            transaction.getFlow().steps
          ).find(
            (step) =>
              step.definition.action === "complete-cart-after-payment-step"
          )
          const completeCartCalled =
            completeCartStep?.invoke.state === TransactionStepState.DONE
          expect(completeCartCalled).toBe(false)

          const orders = await query.graph({
            entity: "order_cart",
            fields: ["id"],
            filters: {
              cart_id: cart.id,
            },
          })

          expect(orders.data).toHaveLength(0)
        })

        it.each(["authorized", "captured"] as const)(
          "should NOT lock or complete an unrelated cart when a %s payment webhook carries a deleted session_id",
          async (action) => {
            const salesChannel = await scModuleService.createSalesChannels({
              name: "Webshop",
            })

            const location = await stockLocationModule.createStockLocations({
              name: "Warehouse",
            })

            const [product] = await productModule.createProducts([
              {
                title: "Test product",
                status: ProductStatus.PUBLISHED,
                variants: [
                  {
                    title: "Test variant",
                    manage_inventory: false,
                  },
                ],
              },
            ])

            const priceSet = await pricingModule.createPriceSets({
              prices: [
                {
                  amount: 3000,
                  currency_code: "usd",
                },
              ],
            })

            await pricingModule.createPricePreferences({
              attribute: "currency_code",
              value: "usd",
              has_tax_inclusive: true,
            })

            await remoteLink.create([
              {
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.PRICING]: {
                  price_set_id: priceSet.id,
                },
              },
              {
                [Modules.SALES_CHANNEL]: {
                  sales_channel_id: salesChannel.id,
                },
                [Modules.STOCK_LOCATION]: {
                  stock_location_id: location.id,
                },
              },
            ])

            const createCartWithSession = async () => {
              const cart = await cartModuleService.createCarts({
                currency_code: "usd",
                sales_channel_id: salesChannel.id,
              })

              await addToCartWorkflow(appContainer).run({
                input: {
                  items: [
                    {
                      variant_id: product.variants[0].id,
                      quantity: 1,
                      requires_shipping: false,
                    },
                  ],
                  cart_id: cart.id,
                },
              })

              await createPaymentCollectionForCartWorkflow(appContainer).run({
                input: {
                  cart_id: cart.id,
                },
              })

              const [payCol] = await remoteQuery(
                remoteQueryObjectFromString({
                  entryPoint: "cart_payment_collection",
                  variables: { filters: { cart_id: cart.id } },
                  fields: ["payment_collection_id"],
                })
              )

              const { result: paymentSession } =
                await createPaymentSessionsWorkflow(appContainer).run({
                  input: {
                    payment_collection_id: payCol.payment_collection_id,
                    provider_id: "pp_system_default",
                    context: {},
                    data: {},
                  },
                })

              return { cart, paymentSession }
            }

            const { cart: unrelatedCart, paymentSession: unrelatedSession } =
              await createCartWithSession()
            const { cart: targetCart, paymentSession: deletedSession } =
              await createCartWithSession()

            await paymentModule.deletePaymentSession(deletedSession.id)

            const lockingModule = appContainer.resolve(Modules.LOCKING)
            const acquireSpy = jest.spyOn(lockingModule, "acquire")

            await processPaymentWorkflow(appContainer).run({
              input: {
                action,
                data: {
                  session_id: deletedSession.id,
                  amount: 3000,
                },
              },
              throwOnError: false,
            })

            const lockedKeys = acquireSpy.mock.calls.map(([key]) => key)
            acquireSpy.mockRestore()

            const [unrelatedSessionAfter] =
              await paymentModule.listPaymentSessions({
                id: unrelatedSession.id,
              })

            const orders = await query.graph({
              entity: "order_cart",
              fields: ["id"],
              filters: {
                cart_id: [unrelatedCart.id, targetCart.id],
              },
            })

            expect(orders.data).toHaveLength(0)
            expect(lockedKeys.flat()).not.toContain(unrelatedCart.id)
            expect(lockedKeys).toEqual([])
            expect(unrelatedSessionAfter.status).toBe("pending")
          }
        )

        it.each([
          ["a payment collection without a cart", false],
          ["a deleted session", true],
        ] as const)(
          "should not query the cart and order link tables without a filter for %s",
          async (_, deleteSession) => {
            const [paymentCollection] =
              await paymentModule.createPaymentCollections([
                { currency_code: "usd", amount: 100 },
              ])

            const paymentSession = await paymentModule.createPaymentSession(
              paymentCollection.id,
              {
                provider_id: "pp_system_default",
                currency_code: "usd",
                amount: 100,
                data: {},
              }
            )

            if (deleteSession) {
              await paymentModule.deletePaymentSession(paymentSession.id)
            }

            const graphSpy = jest.spyOn(query, "graph")

            await processPaymentWorkflow(appContainer).run({
              input: {
                action: "authorized",
                data: {
                  session_id: paymentSession.id,
                  amount: 100,
                },
              },
              throwOnError: false,
            })

            const linkQueries = graphSpy.mock.calls
              .map(([config]) => config)
              .filter((config) =>
                ["order_cart", "cart_payment_collection"].includes(
                  config.entity
                )
              )
            graphSpy.mockRestore()

            const unfilteredLinkQueries = linkQueries.filter(
              (config) =>
                !Object.values(config.filters ?? {}).some(
                  (value) => value !== undefined
                )
            )

            expect(unfilteredLinkQueries).toEqual([])
          }
        )
      })
    })
  },
})
