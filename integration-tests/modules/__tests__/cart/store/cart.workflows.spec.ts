import {
  addShippingMethodToCartWorkflow,
  addToCartWorkflow,
  createCartCreditLinesWorkflow,
  createCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  deleteCartCreditLinesWorkflow,
  deleteLineItemsWorkflow,
  listShippingOptionsForCartWithPricingWorkflow,
  listShippingOptionsForCartWorkflow,
  refreshCartShippingMethodsWorkflow,
  refreshPaymentCollectionForCartWorkflow,
  updateCartWorkflow,
  updateLineItemInCartWorkflow,
  updateTaxLinesWorkflow,
} from "@medusajs/core-flows"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ICartModuleService,
  ICustomerModuleService,
  IFulfillmentModuleService,
  IInventoryService,
  IPaymentModuleService,
  IPricingModuleService,
  IProductModuleService,
  IRegionModuleService,
  ISalesChannelModuleService,
  IStockLocationService,
} from "@medusajs/types"
import {
  ContainerRegistrationKeys,
  Modules,
  PriceListStatus,
  PriceListType,
  ProductStatus,
  RuleOperator,
  TransactionState,
} from "@medusajs/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { seedStorefrontDefaults } from "../../../../helpers/seed-storefront-defaults"
import { createAuthenticatedCustomer } from "../../../helpers/create-authenticated-customer"
import { normalizeBigNumbers } from "@medusajs/test-utils"
import { setTimeout } from "timers/promises"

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
      let remoteLink
      let remoteQuery
      let query
      let storeHeaders
      let salesChannel
      let defaultRegion
      let customer
      let storeHeadersWithCustomer
      let setPricingContextHook: any
      let setShippingOptionsContextHook: any

      /**
       * Wraps a workflow in a registered workflow that fails with `message`
       * after the wrapped workflow finishes, so its compensation runs.
       */
      const failAfterWorkflow = async (
        workflow: any,
        workflowId: string,
        message: string
      ) => {
        const failStep = createStep("throw", async () => {
          throw new Error(message)
        })
        const failingWorkflow = createWorkflow(workflowId, (input: any) => {
          const result = workflow.runAsStep({ input })
          failStep(result)
          return new WorkflowResponse(result)
        })
        await appContainer
          .resolve(Modules.WORKFLOW_ENGINE)
          .registerWorkflows([failingWorkflow])
        return failingWorkflow(appContainer)
      }

      /**
       * Starts `run` while another process holds the cart's lock, then applies
       * `change` to the cart before the lock is released.
       */
      const runWhileCartIsLocked = async (
        cartId: string,
        run: () => Promise<unknown>,
        change: () => Promise<unknown>
      ) => {
        const locking = appContainer.resolve(Modules.LOCKING)

        await locking.acquire(cartId)
        const running = run()
        await setTimeout(1000)
        await change()
        await locking.release(cartId)
        await running
      }

      beforeAll(async () => {
        appContainer = getContainer()
        cartModuleService = appContainer.resolve(Modules.CART)
        regionModuleService = appContainer.resolve(Modules.REGION)
        scModuleService = appContainer.resolve(Modules.SALES_CHANNEL)
        customerModule = appContainer.resolve(Modules.CUSTOMER)
        productModule = appContainer.resolve(Modules.PRODUCT)
        pricingModule = appContainer.resolve(Modules.PRICING)
        paymentModule = appContainer.resolve(Modules.PAYMENT)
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
        listShippingOptionsForCartWorkflow.hooks.setShippingOptionsContext(
          (input) => {
            if (setShippingOptionsContextHook) {
              return setShippingOptionsContextHook(input)
            }
          },
          () => {}
        )
        listShippingOptionsForCartWithPricingWorkflow.hooks.setShippingOptionsContext(
          (input) => {
            if (setShippingOptionsContextHook) {
              return setShippingOptionsContextHook(input)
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

      describe("CreateCartWorkflow", () => {
        it("should create a cart", async () => {
          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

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
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          const { result } = await createCartWorkflow(appContainer).run({
            input: {
              email: "tony@stark.com",
              currency_code: "usd",
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
          })

          const cart = await cartModuleService.retrieveCart(result.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              currency_code: "usd",
              email: "tony@stark.com",
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              customer_id: expect.any(String),
              items: expect.arrayContaining([
                expect.objectContaining({
                  quantity: 1,
                  unit_price: 3000,
                  is_tax_inclusive: true,
                }),
              ]),
            })
          )
        })

        it("should create a cart with items using customer-group price list", async () => {
          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const customer = await customerModule.createCustomers({
            first_name: "Test",
            last_name: "Test",
          })

          const customer_group = await customerModule.createCustomerGroups({
            name: "Test Group",
          })

          await customerModule.addCustomerToGroup({
            customer_id: customer.id,
            customer_group_id: customer_group.id,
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
              stocked_quantity: 2,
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

          await pricingModule.createPriceLists([
            {
              title: "test price list",
              description: "test",
              status: PriceListStatus.ACTIVE,
              type: PriceListType.OVERRIDE,
              prices: [
                {
                  amount: 1500,
                  currency_code: "usd",
                  price_set_id: priceSet.id,
                },
              ],
              rules: {
                "customer.groups.id": [customer_group.id],
              },
            },
          ])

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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          const { result } = await createCartWorkflow(appContainer).run({
            input: {
              currency_code: "usd",
              region_id: region.id,
              customer_id: customer.id,
              sales_channel_id: salesChannel.id,
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
          })

          const cart = await cartModuleService.retrieveCart(result.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  is_tax_inclusive: true,
                  quantity: 1,
                }),
              ]),
            })
          )
        })

        it("should revert if the cart creation fails", async () => {
          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              variants: [
                {
                  title: "Test variant",
                },
              ],
            },
          ])

          const inventoryItem = await inventoryModule.createInventoryItems({
            sku: "inv-1234",
            requires_shipping: false,
          })

          await inventoryModule.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: location.id,
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          const workflow = await failAfterWorkflow(
            createCartWorkflow,
            "test-create-cart-then-fail",
            `Failed to create cart`
          )

          const { transaction } = await workflow.run({
            throwOnError: false,
            input: {
              email: "tony@stark.com",
              currency_code: "usd",
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
          })

          expect(transaction.getState()).toEqual(TransactionState.REVERTED)
        })

        it("should throw when no regions exist", async () => {
          await regionModuleService.deleteRegions(defaultRegion.id)

          const { errors } = await createCartWorkflow(appContainer).run({
            input: {
              email: "tony@stark.com",
              currency_code: "usd",
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            expect.objectContaining({
              error: expect.objectContaining({ message: "No regions found" }),
            }),
          ])
        })

        it("should throw if variants are out of stock", async () => {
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
                },
              ],
            },
          ])

          const inventoryItem = (
            await api.post(
              `/admin/inventory-items`,
              {
                sku: "inv-1234",
                location_levels: [
                  {
                    location_id: location.id,
                    stocked_quantity: 2,
                  },
                ],
              },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/reservations`,
            {
              line_item_id: "line-item-id-1",
              inventory_item_id: inventoryItem.id,
              location_id: location.id,
              description: "test description",
              quantity: 2,
            },
            adminHeaders
          )

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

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
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          const { errors } = await createCartWorkflow(appContainer).run({
            input: {
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "confirm-item-inventory-as-step",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: expect.stringContaining(
                  "Some variant does not have the required inventory"
                ),
              }),
            },
          ])
        })

        it("should pass if variants are out of stock but allow_backorder is true", async () => {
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
                  allow_backorder: true,
                },
              ],
            },
          ])

          const inventoryItem = (
            await api.post(
              `/admin/inventory-items`,
              {
                sku: "inv-1234",
                location_levels: [
                  {
                    location_id: location.id,
                    stocked_quantity: 2,
                  },
                ],
              },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/reservations`,
            {
              line_item_id: "line-item-id-1",
              inventory_item_id: inventoryItem.id,
              location_id: location.id,
              description: "test description",
              quantity: 2,
            },
            adminHeaders
          )

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
          })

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
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          const { errors, result } = await createCartWorkflow(appContainer).run(
            {
              input: {
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
              },
              throwOnError: false,
            }
          )
          expect(errors).toEqual([])

          const cart = await cartModuleService.retrieveCart(result.id, {
            relations: ["items"],
          })

          expect(cart.items).toEqual([
            expect.objectContaining({
              quantity: 1,
              variant_id: product.variants[0].id,
            }),
          ])
        })

        it("should throw if sales channel is disabled", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
            is_disabled: true,
          })

          const { errors } = await createCartWorkflow(appContainer).run({
            input: {
              sales_channel_id: salesChannel.id,
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "find-sales-channel",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: `Unable to assign cart to disabled Sales Channel: Webshop`,
              }),
            },
          ])
        })

        describe("setPricingContext hook", () => {
          it("should use context provided by the hook", async () => {
            const region = await regionModuleService.createRegions({
              name: "US",
              currency_code: "usd",
            })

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
                stocked_quantity: 2,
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
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            setPricingContextHook = function (input) {
              expect(input.region).toEqual(
                expect.objectContaining({
                  id: region.id,
                })
              )
              expect(input.variantIds).toEqual([product.variants[0].id])
              expect(input.salesChannel).toEqual(
                expect.objectContaining({
                  id: salesChannel.id,
                })
              )
              expect(input.customerData).toEqual(
                expect.objectContaining({
                  email: "tony@stark.com",
                })
              )

              return new StepResponse({
                unit_price: 100,
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let calculatePricesHasBeenCalled = false

            const originalFn = pricingModule.calculatePrices.bind(pricingModule)
            pricingModule.calculatePrices = function (...args) {
              calculatePricesHasBeenCalled = true

              const pricingContext = args[1]!.context

              expect(pricingContext).toEqual(
                expect.objectContaining({
                  unit_price: 100,
                  region_id: region.id,
                  currency_code: "usd",
                })
              )

              return originalFn.bind(pricingModule)(...args)
            }

            const { result } = await createCartWorkflow(appContainer).run({
              input: {
                email: "tony@stark.com",
                currency_code: "usd",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
              },
            })

            setPricingContextHook = undefined
            pricingModule.calculatePrices = originalFn

            expect(calculatePricesHasBeenCalled).toBe(true)

            const cart = await cartModuleService.retrieveCart(result.id, {
              relations: ["items"],
            })

            expect(normalizeBigNumbers(cart)).toEqual(
              expect.objectContaining({
                currency_code: "usd",
                email: "tony@stark.com",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                customer_id: expect.any(String),
                items: expect.arrayContaining([
                  expect.objectContaining({
                    quantity: 1,
                    unit_price: 3000,
                    is_tax_inclusive: true,
                  }),
                ]),
              })
            )
          })

          it("should not be able to override the 'customer_id', 'region_id', and the 'currency_code' from the setPricingContext hook", async () => {
            const region = await regionModuleService.createRegions({
              name: "US",
              currency_code: "usd",
            })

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
                stocked_quantity: 2,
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
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            setPricingContextHook = function (input) {
              expect(input.region).toEqual(
                expect.objectContaining({
                  id: region.id,
                })
              )
              expect(input.variantIds).toEqual([product.variants[0].id])
              expect(input.salesChannel).toEqual(
                expect.objectContaining({
                  id: salesChannel.id,
                })
              )
              expect(input.customerData).toEqual(
                expect.objectContaining({
                  email: "tony@stark.com",
                })
              )

              return new StepResponse({
                unit_price: 200,
                currency_code: "inr",
                customer_id: "1",
                region_id: "1",
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let calculatePricesHasBeenCalled = false

            const originalFn = pricingModule.calculatePrices.bind(pricingModule)
            pricingModule.calculatePrices = function (...args) {
              calculatePricesHasBeenCalled = true

              const pricingContext = args[1]!.context

              expect(pricingContext).toEqual(
                expect.objectContaining({
                  unit_price: 200,
                  region_id: region.id,
                  currency_code: "usd",
                })
              )
              expect(pricingContext?.customer_id).toBeDefined()
              expect(pricingContext?.customer_id).not.toEqual("1")

              return originalFn.bind(pricingModule)(...args)
            }

            const { result } = await createCartWorkflow(appContainer).run({
              input: {
                email: "tony@stark.com",
                currency_code: "usd",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
              },
            })

            setPricingContextHook = undefined
            pricingModule.calculatePrices = originalFn

            expect(calculatePricesHasBeenCalled).toBe(true)

            const cart = await cartModuleService.retrieveCart(result.id, {
              relations: ["items"],
            })

            expect(normalizeBigNumbers(cart)).toEqual(
              expect.objectContaining({
                currency_code: "usd",
                email: "tony@stark.com",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                customer_id: expect.any(String),
                items: expect.arrayContaining([
                  expect.objectContaining({
                    quantity: 1,
                    unit_price: 3000,
                    is_tax_inclusive: true,
                  }),
                ]),
              })
            )
          })

          it("should disallow non object response from the setPricingContext hook", async () => {
            const region = await regionModuleService.createRegions({
              name: "US",
              currency_code: "usd",
            })

            const salesChannel = await scModuleService.createSalesChannels({
              name: "Webshop",
            })

            const location = await stockLocationModule.createStockLocations({
              name: "Warehouse",
            })

            const [product] = await productModule.createProducts([
              {
                title: "Test product",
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
                stocked_quantity: 2,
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
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            setPricingContextHook = function (input) {
              expect(input.region).toEqual(
                expect.objectContaining({
                  id: region.id,
                })
              )
              expect(input.variantIds).toEqual([product.variants[0].id])
              expect(input.salesChannel).toEqual(
                expect.objectContaining({
                  id: salesChannel.id,
                })
              )
              expect(input.customerData).toEqual(
                expect.objectContaining({
                  email: "tony@stark.com",
                })
              )

              return new StepResponse([1])
            }

            const { errors } = await createCartWorkflow(appContainer).run({
              throwOnError: false,
              input: {
                email: "tony@stark.com",
                currency_code: "usd",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
              },
            })

            setPricingContextHook = undefined

            expect(errors).toHaveLength(1)
            expect(errors[0]).toEqual(
              expect.objectContaining({
                action: "get-setPricingContext-result",
                handlerType: "invoke",
                error: expect.objectContaining({
                  issues: [
                    {
                      code: "invalid_type",
                      expected: "record",
                      message: "Invalid input: expected record, received array",
                      path: [],
                    },
                  ],
                }),
              })
            )
          })
        })

        describe("compensation", () => {
          it("should delete created customer if cart-creation fails", async () => {
            expect.assertions(2)
            const workflow = await failAfterWorkflow(
              createCartWorkflow,
              "test-create-cart-new-customer-then-fail",
              `Failed to create cart`
            )

            const { errors } = await workflow.run({
              input: {
                email: "tony@stark-industries.com",
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to create cart`,
                }),
              },
            ])

            const customers = await customerModule.listCustomers({
              email: "tony@stark-industries.com",
            })

            expect(customers).toHaveLength(0)
          })

          it("should not delete existing customer if cart-creation fails", async () => {
            expect.assertions(2)
            const workflow = await failAfterWorkflow(
              createCartWorkflow,
              "test-create-cart-existing-customer-then-fail",
              `Failed to create cart`
            )

            const customer = await customerModule.createCustomers({
              email: "tony@stark-industries.com",
            })

            const { errors } = await workflow.run({
              input: {
                customer_id: customer.id,
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to create cart`,
                }),
              },
            ])

            const customers = await customerModule.listCustomers({
              email: "tony@stark-industries.com",
            })

            expect(customers).toHaveLength(1)
          })
        })
      })

      describe("UpdateCartWorkflow", () => {
        it("should remove item with custom price when region is updated", async () => {
          const hookCallback = jest.fn()
          addToCartWorkflow.hooks.validate((data) => {
            hookCallback(data)
          })

          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
            },
            {
              name: "EU",
              currency_code: "eur",
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions.find((r) => r.currency_code === "usd")!.id,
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
              {
                amount: 2000,
                currency_code: "eur",
              },
            ],
          })

          await pricingModule.createPricePreferences([
            {
              attribute: "currency_code",
              value: "usd",
              is_tax_inclusive: true,
            },
          ])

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

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code", "sales_channel_id"],
          })

          const wfInput = {
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
              },
              {
                title: "Test item",
                subtitle: "Test subtitle",
                thumbnail: "some-url",
                requires_shipping: true,
                is_discountable: false,
                is_tax_inclusive: false,
                unit_price: 1500,
                metadata: {
                  foo: "bar",
                },
                quantity: 1,
              },
            ],
            cart_id: cart.id,
          }
          await addToCartWorkflow(appContainer).run({
            input: wfInput,
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(hookCallback).toHaveBeenCalledWith({
            cart: {
              completed_at: null,
              id: expect.stringContaining("cart_"),
              sales_channel_id: expect.stringContaining("sc_"),
              currency_code: "usd",
              locale: null,
              region_id: expect.stringContaining("reg_"),
              shipping_address: null,
              item_total: 0,
              total: 0,
              email: null,
              customer_id: null,
            },
            input: wfInput,
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  // Regular line item
                  id: expect.any(String),
                  is_discountable: true,
                  is_tax_inclusive: true,
                  is_custom_price: false,
                  quantity: 1,
                  requires_shipping: false, // product doesn't have a shipping profile nor inventory items that require shipping
                  title: "Test product",
                  subtitle: "Test variant",
                  unit_price: 3000,
                  updated_at: expect.any(Date),
                }),
                expect.objectContaining({
                  // Custom line item
                  id: expect.any(String),
                  is_discountable: false,
                  is_giftcard: false,
                  is_tax_inclusive: false,
                  is_custom_price: true,
                  quantity: 1,
                  metadata: {
                    foo: "bar",
                  },
                  requires_shipping: true, // overriden when adding to cart
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  title: "Test item",
                  unit_price: 1500,
                  updated_at: expect.any(Date),
                }),
              ]),
            })
          )

          await updateCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
              region_id: regions.find((r) => r.currency_code === "eur")!.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "eur",
              items: expect.arrayContaining([
                expect.objectContaining({
                  // Regular line item
                  id: expect.any(String),
                  is_discountable: true,
                  is_tax_inclusive: false,
                  is_custom_price: false,
                  quantity: 1,
                  requires_shipping: false,
                  title: "Test product",
                  subtitle: "Test variant",
                  unit_price: 2000,
                  updated_at: expect.any(Date),
                }),
              ]),
            })
          )
          expect(cart.items?.length).toEqual(1)
        })

        it("should update cart shipping address fields", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions[0].id,
            shipping_address: {
              first_name: "John",
              last_name: "Doe",
              address_1: "123 Main St",
              city: "New York",
              country_code: "us",
              postal_code: "10001",
            },
          })

          const shippingAddressId = cart.shipping_address?.id

          await updateCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
              shipping_address: {
                id: shippingAddressId,
                first_name: "Jane",
                last_name: "Smith",
                address_1: "456 Oak Ave",
                city: "Los Angeles",
                country_code: "us",
                postal_code: "90001",
              },
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["shipping_address"],
          })

          expect(cart.shipping_address).toEqual(
            expect.objectContaining({
              id: shippingAddressId,
              first_name: "Jane",
              last_name: "Smith",
              address_1: "456 Oak Ave",
              city: "Los Angeles",
              country_code: "us",
              postal_code: "90001",
            })
          )
        })

        it("should update cart billing address fields", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions[0].id,
            billing_address: {
              first_name: "John",
              last_name: "Doe",
              address_1: "123 Main St",
              city: "New York",
              country_code: "us",
              postal_code: "10001",
            },
          })

          const billingAddressId = cart.billing_address?.id

          await updateCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
              billing_address: {
                id: billingAddressId,
                first_name: "Jane",
                last_name: "Smith",
                address_1: "456 Oak Ave",
                city: "Los Angeles",
                country_code: "us",
                postal_code: "90001",
              },
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["billing_address"],
          })

          expect(cart.billing_address).toEqual(
            expect.objectContaining({
              id: billingAddressId,
              first_name: "Jane",
              last_name: "Smith",
              address_1: "456 Oak Ave",
              city: "Los Angeles",
              country_code: "us",
              postal_code: "90001",
            })
          )
        })

        it("should update both shipping and billing addresses simultaneously", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions[0].id,
            shipping_address: {
              first_name: "John",
              last_name: "Doe",
              address_1: "123 Main St",
              city: "New York",
              country_code: "us",
              postal_code: "10001",
            },
            billing_address: {
              first_name: "John",
              last_name: "Doe",
              address_1: "789 Business Blvd",
              city: "Chicago",
              country_code: "us",
              postal_code: "60601",
            },
          })

          const shippingAddressId = cart.shipping_address?.id
          const billingAddressId = cart.billing_address?.id

          await updateCartWorkflow(appContainer).run({
            input: {
              id: cart.id,
              shipping_address: {
                id: shippingAddressId,
                first_name: "Jane",
                last_name: "Smith",
                address_1: "456 Oak Ave",
                city: "Los Angeles",
                country_code: "us",
                postal_code: "90001",
              },
              billing_address: {
                id: billingAddressId,
                first_name: "Jane",
                last_name: "Smith",
                address_1: "321 Corporate Dr",
                city: "San Francisco",
                country_code: "us",
                postal_code: "94102",
              },
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["shipping_address", "billing_address"],
          })

          expect(cart.shipping_address).toEqual(
            expect.objectContaining({
              id: shippingAddressId,
              first_name: "Jane",
              last_name: "Smith",
              address_1: "456 Oak Ave",
              city: "Los Angeles",
              postal_code: "90001",
            })
          )

          expect(cart.billing_address).toEqual(
            expect.objectContaining({
              id: billingAddressId,
              first_name: "Jane",
              last_name: "Smith",
              address_1: "321 Corporate Dr",
              city: "San Francisco",
              postal_code: "94102",
            })
          )
        })

        it("should not copy the customer of an address that belongs to another cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const region = await regionModuleService.createRegions({
            name: "US",
            currency_code: "usd",
            countries: ["us"],
          })

          const [otherCart, cart] = await cartModuleService.createCarts([
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: {
                customer_id: "cus_other",
                address_1: "123 Main St",
                country_code: "us",
              },
            },
            {
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
              region_id: region.id,
            },
          ])
          const addressId = otherCart.shipping_address!.id

          await updateCartWorkflow(appContainer).run({
            input: { id: cart.id, shipping_address: { id: addressId } },
          })

          const { result: createdCart } = await createCartWorkflow(
            appContainer
          ).run({
            input: {
              sales_channel_id: salesChannel.id,
              region_id: region.id,
              shipping_address: addressId,
            },
          })

          const carts = await cartModuleService.listCarts(
            { id: [cart.id, createdCart.id] },
            { relations: ["shipping_address"] }
          )

          expect(carts).toHaveLength(2)
          for (const { shipping_address } of carts) {
            expect(shipping_address).toEqual(
              expect.objectContaining({
                address_1: "123 Main St",
                customer_id: null,
              })
            )
          }
        })

        it("should rollback address updates on workflow failure", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions[0].id,
            shipping_address: {
              first_name: "John",
              last_name: "Doe",
              address_1: "123 Main St",
              city: "New York",
              country_code: "us",
              postal_code: "10001",
            },
          })

          const originalShippingAddress = { ...cart.shipping_address }
          const shippingAddressId = cart.shipping_address?.id

          const workflow = await failAfterWorkflow(
            updateCartWorkflow,
            "test-update-cart-then-fail",
            "Simulated failure"
          )

          const { errors } = await workflow.run({
            input: {
              id: cart.id,
              shipping_address: {
                id: shippingAddressId,
                first_name: "Jane",
                last_name: "Smith",
                address_1: "456 Oak Ave",
                city: "Los Angeles",
                country_code: "us",
                postal_code: "90001",
              },
            },
            throwOnError: false,
          })

          expect(errors).toBeDefined()
          expect(errors?.length).toBeGreaterThan(0)

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["shipping_address"],
          })

          expect(cart.shipping_address).toEqual(
            expect.objectContaining({
              id: shippingAddressId,
              first_name: originalShippingAddress.first_name,
              last_name: originalShippingAddress.last_name,
              address_1: originalShippingAddress.address_1,
              city: originalShippingAddress.city,
              postal_code: originalShippingAddress.postal_code,
            })
          )
        })

        it("should restore the cart's addresses when an update with new addresses fails", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const regions = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: regions[0].id,
            email: "before@test.com",
            shipping_address: {
              address_1: "123 Main St",
              country_code: "us",
            },
          })

          const shippingAddressId = cart.shipping_address?.id

          const workflow = await failAfterWorkflow(
            updateCartWorkflow,
            "test-update-cart-new-addresses-then-fail",
            "Simulated failure"
          )

          const { errors } = await workflow.run({
            input: {
              id: cart.id,
              email: "after@test.com",
              shipping_address: {
                address_1: "456 Oak Ave",
                country_code: "us",
              },
              billing_address: {
                address_1: "789 Business Blvd",
                country_code: "us",
              },
            },
            throwOnError: false,
          })

          expect(errors?.length).toBeGreaterThan(0)

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["shipping_address", "billing_address"],
          })

          expect(cart.email).toEqual("before@test.com")
          expect(cart.shipping_address).toEqual(
            expect.objectContaining({
              id: shippingAddressId,
              address_1: "123 Main St",
            })
          )
          expect(cart.billing_address).toBeNull()
        })

        it("should restore the cart's shipping address when a region update fails", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const [usRegion, euRegion] = await regionModuleService.createRegions([
            {
              name: "US",
              currency_code: "usd",
              countries: ["us"],
            },
            {
              name: "EU",
              currency_code: "eur",
              countries: ["de", "fr"],
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: usRegion.id,
            shipping_address: {
              address_1: "123 Main St",
              country_code: "us",
            },
          })

          const shippingAddressId = cart.shipping_address?.id

          const workflow = await failAfterWorkflow(
            updateCartWorkflow,
            "test-update-cart-region-then-fail",
            "Simulated failure"
          )

          const { errors } = await workflow.run({
            input: {
              id: cart.id,
              region_id: euRegion.id,
            },
            throwOnError: false,
          })

          expect(errors?.length).toBeGreaterThan(0)

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["shipping_address"],
          })

          expect(cart.region_id).toEqual(usRegion.id)
          expect(cart.shipping_address).toEqual(
            expect.objectContaining({
              id: shippingAddressId,
              address_1: "123 Main St",
            })
          )
        })
      })

      describe("AddToCartWorkflow", () => {
        it("should add item to cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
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
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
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
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 3000,
                  is_tax_inclusive: true,
                  quantity: 1,
                  title: "Test product",
                  subtitle: "Test variant",
                }),
              ]),
            })
          )
        })

        it("should add one item with variant thumbnail and one item with product thumbnail", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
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

          const [product1, product2] = await productModule.createProducts([
            {
              title: "Test product 1",
              status: ProductStatus.PUBLISHED,
              thumbnail: "product-thumbnail-1",
              variants: [
                {
                  title: "Test variant 1",
                  manage_inventory: false,
                },
              ],
            },
            {
              title: "Test product 2",
              status: ProductStatus.PUBLISHED,
              thumbnail: "product-thumbnail-2",
              variants: [
                {
                  title: "Test variant 2",
                  manage_inventory: false,
                  thumbnail: "variant-thumbnail-2",
                },
              ],
            },
          ])

          const priceSet1 = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 30,
                currency_code: "usd",
              },
            ],
          })

          const priceSet2 = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 30,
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
                variant_id: product1.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet1.id,
              },
            },
          ])

          await remoteLink.create([
            {
              [Modules.PRODUCT]: {
                variant_id: product2.variants[0].id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet2.id,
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
                  variant_id: product1.variants[0].id,
                  quantity: 1,
                },
                {
                  variant_id: product2.variants[0].id,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(cart.items).toHaveLength(2)
          expect(cart.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                variant_id: product1.variants.find(
                  (v) => v.title === "Test variant 1"
                )!.id,
                thumbnail: "product-thumbnail-1",
              }),
              expect.objectContaining({
                variant_id: product2.variants.find(
                  (v) => v.title === "Test variant 2"
                )!.id,
                thumbnail: "variant-thumbnail-2",
              }),
            ])
          )
        })

        it("should add custom item to cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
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
                  requires_shipping: true,
                  is_discountable: false,
                  is_tax_inclusive: false,
                  unit_price: 3000,
                  metadata: {
                    foo: "bar",
                  },
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: [
                expect.objectContaining({
                  cart_id: expect.any(String),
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
                  requires_shipping: true,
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
                }),
              ],
            })
          )
        })

        it("should add item to cart with price list", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const customer = await customerModule.createCustomers({
            first_name: "Test",
            last_name: "Test",
          })

          const customer_group = await customerModule.createCustomerGroups({
            name: "Test Group",
          })

          await customerModule.addCustomerToGroup({
            customer_id: customer.id,
            customer_group_id: customer_group.id,
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            customer_id: customer.id,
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
              stocked_quantity: 2,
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

          await pricingModule.createPriceLists([
            {
              title: "test price list",
              description: "test",
              status: PriceListStatus.ACTIVE,
              type: PriceListType.OVERRIDE,
              prices: [
                {
                  amount: 1500,
                  currency_code: "usd",
                  price_set_id: priceSet.id,
                },
              ],
              rules: {
                "customer.groups.id": [customer_group.id],
              },
            },
          ])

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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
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
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 1500,
                  is_tax_inclusive: true,
                  quantity: 1,
                  title: "Test product",
                  subtitle: "Test variant",
                }),
              ]),
            })
          )
        })

        it("should throw if product is not published", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
              status: ProductStatus.DRAFT,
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
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code", "sales_channel_id"],
          })

          const { errors } = await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "get-variant-items-with-prices-workflow-as-step",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: expect.stringContaining(
                  `Variants ${product.variants[0].id} do not exist or belong to a product that is not published`
                ),
              }),
            },
          ])
        })

        it("should throw if variant doesn't exist", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          const { errors } = await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: "var_1234",
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "get-variant-items-with-prices-workflow-as-step",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: expect.stringContaining(
                  `Variants var_1234 do not exist or belong to a product that is not published`
                ),
              }),
            },
          ])
        })

        it("should throw if no price sets for variant exist", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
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
              stocked_quantity: 2,
              reserved_quantity: 0,
            },
          ])

          await remoteLink.create([
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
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

          const { errors } = await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                },
              ],
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "get-variant-items-with-prices-workflow-as-step",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: expect.stringContaining(
                  `Variants with IDs ${product.variants[0].id} do not have a price`
                ),
              }),
            },
          ])
        })

        it("should add item to cart with unit_price when variant has no price set", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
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
              stocked_quantity: 2,
              reserved_quantity: 0,
            },
          ])

          await remoteLink.create([
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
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

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code", "sales_channel_id"],
          })

          // Add item with unit_price specified even though variant has no price set
          await addToCartWorkflow(appContainer).run({
            input: {
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  unit_price: 5000,
                },
              ],
              cart_id: cart.id,
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: expect.arrayContaining([
                expect.objectContaining({
                  unit_price: 5000,
                  is_custom_price: true,
                  quantity: 1,
                  title: "Test product",
                  subtitle: "Test variant",
                }),
              ]),
            })
          )
        })

        describe("setPricingContext hook", () => {
          it("should use context provided by the hook", async () => {
            const salesChannel = await scModuleService.createSalesChannels({
              name: "Webshop",
            })

            const location = await stockLocationModule.createStockLocations({
              name: "Warehouse",
            })

            let cart = await cartModuleService.createCarts({
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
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
                stocked_quantity: 2,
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
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            cart = await cartModuleService.retrieveCart(cart.id, {
              select: ["id", "region_id", "currency_code", "sales_channel_id"],
            })

            setPricingContextHook = function (input) {
              expect(input.cart).toEqual(expect.objectContaining(cart))
              expect(input.variantIds).toEqual([product.variants[0].id])
              return new StepResponse({
                unit_price: 100,
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let pricingContext: any
            let calculatePricessHaveBeenCalled = false
            const originalFn = pricingModule.calculatePrices.bind(pricingModule)
            pricingModule.calculatePrices = function (...args) {
              pricingContext = args[1]!
              calculatePricessHaveBeenCalled = true

              expect(pricingContext).toEqual(
                expect.objectContaining({
                  context: expect.objectContaining({
                    unit_price: 100,
                    currency_code: "usd",
                  }),
                })
              )

              return originalFn.bind(pricingModule)(...args)
            }

            await addToCartWorkflow(appContainer).run({
              input: {
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
                cart_id: cart.id,
              },
            })

            setPricingContextHook = undefined
            pricingModule.calculatePrices = originalFn

            expect(calculatePricessHaveBeenCalled).toBe(true)

            cart = await cartModuleService.retrieveCart(cart.id, {
              relations: ["items"],
            })

            expect(normalizeBigNumbers(cart)).toEqual(
              expect.objectContaining({
                id: cart.id,
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 3000,
                    is_tax_inclusive: true,
                    quantity: 1,
                    title: "Test product",
                  }),
                ]),
              })
            )
          })

          it("should not be able to override the 'customer_id', 'region_id', and the 'currency_code' from the setPricingContext hook", async () => {
            const salesChannel = await scModuleService.createSalesChannels({
              name: "Webshop",
            })

            const location = await stockLocationModule.createStockLocations({
              name: "Warehouse",
            })

            let cart = await cartModuleService.createCarts({
              currency_code: "usd",
              sales_channel_id: salesChannel.id,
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
                stocked_quantity: 2,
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
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            cart = await cartModuleService.retrieveCart(cart.id, {
              select: [
                "id",
                "region_id",
                "currency_code",
                "sales_channel_id",
                "customer_id",
              ],
            })

            setPricingContextHook = function (input) {
              expect(input.cart).toEqual(expect.objectContaining(cart))
              expect(input.variantIds).toEqual([product.variants[0].id])
              return new StepResponse({
                unit_price: 200,
                currency_code: "inr",
                customer_id: "1",
                region_id: "1",
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let pricingContext: any
            let calculatePricessHaveBeenCalled = false

            const originalFn = pricingModule.calculatePrices.bind(pricingModule)
            pricingModule.calculatePrices = function (...args) {
              pricingContext = args[1]!
              calculatePricessHaveBeenCalled = true

              expect(pricingContext).toEqual(
                expect.objectContaining({
                  context: expect.objectContaining({
                    unit_price: 200,
                    region_id: cart.region_id,
                    customer_id: cart.customer_id,
                    currency_code: "usd",
                  }),
                })
              )

              return originalFn.bind(pricingModule)(...arguments)
            }

            await addToCartWorkflow(appContainer).run({
              input: {
                items: [
                  {
                    variant_id: product.variants[0].id,
                    quantity: 1,
                  },
                ],
                cart_id: cart.id,
              },
            })

            setPricingContextHook = undefined
            pricingModule.calculatePrices = originalFn

            cart = await cartModuleService.retrieveCart(cart.id, {
              relations: ["items"],
            })

            expect(calculatePricessHaveBeenCalled).toBe(true)

            expect(normalizeBigNumbers(cart)).toEqual(
              expect.objectContaining({
                id: cart.id,
                currency_code: "usd",
                items: expect.arrayContaining([
                  expect.objectContaining({
                    unit_price: 3000,
                    is_tax_inclusive: true,
                    quantity: 1,
                    title: "Test product",
                  }),
                ]),
              })
            )
          })
        })
      })

      describe("updateLineItemInCartWorkflow", () => {
        it("should update item in cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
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
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
                unit_price: 5000,
                is_custom_price: true,
                title: "Test product",
              },
            ],
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code"],
            relations: ["items", "items.variant_id", "items.metadata"],
          })

          const item = cart.items?.[0]!

          await updateLineItemInCartWorkflow(appContainer).run({
            input: {
              item_id: item.id,
              update: {
                metadata: {
                  foo: "bar",
                },
                quantity: 2,
              },
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          const updatedItem = await cartModuleService.retrieveLineItem(item.id)

          expect(updatedItem).toEqual(
            expect.objectContaining({
              id: item.id,
              unit_price: 5000,
              is_custom_price: true,
              quantity: 2,
              title: "Test product",
            })
          )
        })

        it("should update custom item in cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            items: [
              {
                title: "Test item",
                subtitle: "Test subtitle",
                thumbnail: "some-url",
                requires_shipping: true,
                is_discountable: false,
                is_tax_inclusive: false,
                is_custom_price: true,
                variant_id: "some_random_id",
                unit_price: 3000,
                metadata: {
                  foo: "bar",
                },
                quantity: 1,
              },
            ],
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
            relations: ["items"],
          })

          await updateLineItemInCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              item_id: cart.items?.[0]!.id!,
              update: {
                quantity: 2,
                title: "Some other title",
              },
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: [
                expect.objectContaining({
                  cart_id: expect.any(String),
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
                  quantity: 2,
                  raw_compare_at_unit_price: null,
                  raw_unit_price: {
                    precision: 20,
                    value: "3000",
                  },
                  requires_shipping: true,
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  title: "Some other title",
                  unit_price: 3000,
                  updated_at: expect.any(Date),
                  variant_barcode: null,
                  variant_id: "some_random_id",
                  variant_option_values: null,
                  variant_sku: null,
                  variant_title: null,
                }),
              ],
            })
          )

          await updateLineItemInCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              item_id: cart.items?.[0]!.id!,
              update: {
                quantity: 4,
              },
            },
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            relations: ["items"],
          })

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              items: [
                expect.objectContaining({
                  cart_id: expect.any(String),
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
                  quantity: 4,
                  raw_compare_at_unit_price: null,
                  raw_unit_price: {
                    precision: 20,
                    value: "3000",
                  },
                  requires_shipping: true,
                  subtitle: "Test subtitle",
                  thumbnail: "some-url",
                  title: "Some other title",
                  unit_price: 3000,
                  updated_at: expect.any(Date),
                  variant_barcode: null,
                  variant_id: "some_random_id",
                  variant_option_values: null,
                  variant_sku: null,
                  variant_title: null,
                }),
              ],
            })
          )
        })

        it("should update unit price of regular item in cart", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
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
              stocked_quantity: 2,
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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code"],
            relations: ["items", "items.variant_id", "items.metadata"],
          })

          const item = cart.items?.[0]!

          await updateLineItemInCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              item_id: item.id,
              update: {
                metadata: {
                  foo: "bar",
                },
                unit_price: 4000,
                quantity: 2,
              },
            },
          })

          const updatedItem = await cartModuleService.retrieveLineItem(item.id)

          expect(updatedItem).toEqual(
            expect.objectContaining({
              id: item.id,
              unit_price: 4000,
              is_custom_price: true,
              quantity: 2,
              title: "Test item",
            })
          )
        })
      })

      describe("updateLineItemInCartWorkflow", () => {
        it("should update item in cart with price list", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const customer = await customerModule.createCustomers({
            first_name: "Test",
            last_name: "Test",
          })

          const customer_group = await customerModule.createCustomerGroups({
            name: "Test Group",
          })

          await customerModule.addCustomerToGroup({
            customer_id: customer.id,
            customer_group_id: customer_group.id,
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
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
              stocked_quantity: 2,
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

          await pricingModule.createPriceLists([
            {
              title: "test price list",
              description: "test",
              status: PriceListStatus.ACTIVE,
              type: PriceListType.OVERRIDE,
              prices: [
                {
                  amount: 1500,
                  currency_code: "usd",
                  price_set_id: priceSet.id,
                },
              ],
              rules: {
                "customer.groups.id": [customer_group.id],
              },
            },
          ])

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
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            customer_id: customer.id,
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
                title: "Test item",
                unit_price: 5000,
              },
            ],
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code"],
            relations: ["items", "items.variant_id", "items.metadata"],
          })

          const item = cart.items?.[0]!

          await updateLineItemInCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              item_id: item.id,
              update: {
                metadata: {
                  foo: "bar",
                },
                quantity: 2,
              },
            },
            throwOnError: true,
          })

          const updatedItem = await cartModuleService.retrieveLineItem(item.id)

          expect(updatedItem).toEqual(
            expect.objectContaining({
              id: item.id,
              unit_price: 1500,
              quantity: 2,
            })
          )
        })

        it("should throw insufficient inventory", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          const location = await stockLocationModule.createStockLocations({
            name: "Warehouse",
          })

          const [product] = await productModule.createProducts([
            {
              title: "Test product",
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
              stocked_quantity: 2,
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
            {
              [Modules.PRODUCT]: {
                variant_id: product.variants[0].id,
              },
              [Modules.INVENTORY]: {
                inventory_item_id: inventoryItem.id,
              },
            },
          ])

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            items: [
              {
                variant_id: product.variants[0].id,
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id", "region_id", "currency_code"],
            relations: ["items", "items.variant_id", "items.metadata"],
          })

          const item = cart.items?.[0]!

          const { errors } = await updateLineItemInCartWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
              item_id: item.id,
              update: {
                metadata: {
                  foo: "bar",
                },
                quantity: 3,
              },
            },
            throwOnError: false,
          })

          expect(errors).toEqual([
            {
              action: "confirm-item-inventory-as-step",
              handlerType: "invoke",
              error: expect.objectContaining({
                message: `Some variant does not have the required inventory`,
              }),
            },
          ])
        })

        describe("compensation", () => {
          it("should revert line item update to original state", async () => {
            expect.assertions(2)
            const workflow = await failAfterWorkflow(
              updateLineItemInCartWorkflow,
              "test-update-line-item-then-fail",
              `Failed to update something after line items`
            )

            const salesChannel = await scModuleService.createSalesChannels({
              name: "Webshop",
            })

            const location = await stockLocationModule.createStockLocations({
              name: "Warehouse",
            })

            const [product] = await productModule.createProducts([
              {
                title: "Test product",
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
                stocked_quantity: 2,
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
              {
                [Modules.PRODUCT]: {
                  variant_id: product.variants[0].id,
                },
                [Modules.INVENTORY]: {
                  inventory_item_id: inventoryItem.id,
                },
              },
            ])

            let cart = await cartModuleService.createCarts({
              sales_channel_id: salesChannel.id,
              currency_code: "usd",
              items: [
                {
                  variant_id: product.variants[0].id,
                  quantity: 1,
                  unit_price: 3000,
                  title: "Test item",
                },
              ],
            })

            cart = await cartModuleService.retrieveCart(cart.id, {
              select: ["id", "region_id", "currency_code"],
              relations: ["items", "items.variant_id", "items.metadata"],
            })

            const item = cart.items?.[0]!

            const { errors } = await workflow.run({
              input: {
                cart_id: cart.id,
                item_id: item.id,
                update: {
                  metadata: {
                    foo: "bar",
                  },
                  title: "Test item updated",
                  quantity: 2,
                },
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to update something after line items`,
                }),
              },
            ])

            const updatedItem = await cartModuleService.retrieveLineItem(
              item.id
            )

            expect(updatedItem).toEqual(
              expect.objectContaining({
                id: item.id,
                unit_price: 3000,
                quantity: 1,
                title: "Test item",
              })
            )
          })
        })
      })

      describe("deleteLineItems", () => {
        it("should delete items in cart", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "usd",
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          const items = await cartModuleService.listLineItems({
            cart_id: cart.id,
          })

          await deleteLineItemsWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              ids: items.map((i) => i.id),
            },
            throwOnError: false,
          })

          const [deletedItem] = await cartModuleService.listLineItems({
            id: items.map((i) => i.id),
          })

          expect(deletedItem).toBeUndefined()
        })

        describe("compensation", () => {
          it("should restore line item if delete fails", async () => {
            const workflow = await failAfterWorkflow(
              deleteLineItemsWorkflow,
              "test-delete-line-items-then-fail",
              `Failed to do something after deleting line items`
            )

            const cart = await cartModuleService.createCarts({
              currency_code: "usd",
              items: [
                {
                  quantity: 1,
                  unit_price: 3000,
                  title: "Test item",
                },
              ],
            })

            const items = await cartModuleService.listLineItems({
              cart_id: cart.id,
            })

            const { errors } = await workflow.run({
              input: {
                cart_id: cart.id,
                ids: items.map((i) => i.id),
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to do something after deleting line items`,
                }),
              },
            ])

            const updatedItem = await cartModuleService.retrieveLineItem(
              items[0].id
            )

            expect(updatedItem).not.toBeUndefined()
          })
        })
      })

      describe("createPaymentCollectionForCart", () => {
        it("should create a payment collection and link it to cart", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          await createPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          const result = await remoteQuery(
            {
              cart: {
                fields: ["id"],
                payment_collection: {
                  fields: ["id", "amount", "currency_code"],
                },
              },
            },
            {
              cart: {
                id: cart.id,
              },
            }
          )

          expect(result).toEqual([
            expect.objectContaining({
              id: cart.id,
              payment_collection: expect.objectContaining({
                amount: 5000,
                currency_code: "dkk",
              }),
            }),
          ])
        })

        describe("compensation", () => {
          it("should dismiss cart <> payment collection link and delete created payment collection", async () => {
            const workflow = await failAfterWorkflow(
              createPaymentCollectionForCartWorkflow,
              "test-create-payment-collection-then-fail",
              `Failed to do something after linking cart and payment collection`
            )

            const region = await regionModuleService.createRegions({
              name: "US",
              currency_code: "usd",
            })

            const cart = await cartModuleService.createCarts({
              currency_code: "usd",
              region_id: region.id,
              items: [
                {
                  quantity: 1,
                  unit_price: 5000,
                  title: "Test item",
                },
              ],
            })

            const { errors } = await workflow.run({
              input: {
                cart_id: cart.id,
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to do something after linking cart and payment collection`,
                }),
              },
            ])

            const carts = await remoteQuery(
              {
                cart: {
                  fields: ["id"],
                  payment_collection: {
                    fields: ["id", "amount", "currency_code"],
                  },
                },
              },
              {
                cart: {
                  id: cart.id,
                },
              }
            )

            const payCols = await remoteQuery({
              payment_collection: {
                fields: ["id"],
              },
            })

            expect(carts).toEqual([
              expect.objectContaining({
                id: cart.id,
                payment_collection: undefined,
              }),
            ])
            expect(payCols.length).toEqual(0)
          })
        })
      })

      describe("refreshPaymentCollectionForCart", () => {
        it("should refresh a payment collection for a cart", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          const paymentCollection =
            await paymentModule.createPaymentCollections({
              amount: 5001,
              currency_code: "dkk",
            })

          const paymentSession = await paymentModule.createPaymentSession(
            paymentCollection.id,
            {
              amount: 5001,
              currency_code: "dkk",
              data: {},
              provider_id: "pp_system_default",
            }
          )

          await remoteLink.create([
            {
              [Modules.CART]: {
                cart_id: cart.id,
              },
              [Modules.PAYMENT]: {
                payment_collection_id: paymentCollection.id,
              },
            },
          ])

          await refreshPaymentCollectionForCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          const updatedPaymentCollection =
            await paymentModule.retrievePaymentCollection(paymentCollection.id)

          expect(updatedPaymentCollection).toEqual(
            expect.objectContaining({
              id: paymentCollection.id,
              amount: 5000,
            })
          )

          const sessionShouldNotExist = await paymentModule.listPaymentSessions(
            { id: paymentSession.id },
            { withDeleted: true }
          )

          expect(sessionShouldNotExist).toHaveLength(0)
        })

        it("should use the cart's total after waiting for its lock", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            items: [{ quantity: 1, unit_price: 5000, title: "Test item" }],
          })

          const paymentCollection =
            await paymentModule.createPaymentCollections({
              amount: 5000,
              currency_code: "dkk",
            })

          await remoteLink.create({
            [Modules.CART]: { cart_id: cart.id },
            [Modules.PAYMENT]: { payment_collection_id: paymentCollection.id },
          })

          await runWhileCartIsLocked(
            cart.id,
            () =>
              refreshPaymentCollectionForCartWorkflow(appContainer).run({
                input: { cart_id: cart.id },
              }),
            () =>
              cartModuleService.addLineItems(cart.id, [
                { quantity: 1, unit_price: 3000, title: "Added item" },
              ])
          )

          const updatedPaymentCollection =
            await paymentModule.retrievePaymentCollection(paymentCollection.id)

          expect(updatedPaymentCollection.amount).toEqual(8000)
        })

        describe("compensation", () => {
          it("should revert payment collection amount and create a new payment session", async () => {
            const region = await regionModuleService.createRegions({
              name: "US",
              currency_code: "usd",
            })

            const testCart = await cartModuleService.createCarts({
              currency_code: "usd",
              region_id: region.id,
              items: [
                {
                  quantity: 1,
                  unit_price: 5000,
                  title: "Test item",
                },
              ],
            })

            const paymentCollection =
              await paymentModule.createPaymentCollections({
                amount: 5000,
                currency_code: "dkk",
              })

            const paymentSession = await paymentModule.createPaymentSession(
              paymentCollection.id,
              {
                amount: 5000,
                currency_code: "dkk",
                data: {},
                provider_id: "pp_system_default",
              }
            )

            await remoteLink.create([
              {
                [Modules.CART]: {
                  cart_id: testCart.id,
                },
                [Modules.PAYMENT]: {
                  payment_collection_id: paymentCollection.id,
                },
              },
            ])

            const workflow = await failAfterWorkflow(
              refreshPaymentCollectionForCartWorkflow,
              "test-refresh-payment-collection-then-fail",
              `Failed to do something after updating payment collections`
            )

            const { errors } = await workflow.run({
              input: {
                cart_id: testCart.id,
              },
              throwOnError: false,
            })

            expect(errors).toEqual([
              {
                action: "throw",
                handlerType: "invoke",
                error: expect.objectContaining({
                  message: `Failed to do something after updating payment collections`,
                }),
              },
            ])

            const updatedPaymentCollection =
              await paymentModule.retrievePaymentCollection(
                paymentCollection.id,
                {
                  relations: ["payment_sessions"],
                }
              )

            const sessions = await paymentModule.listPaymentSessions({
              payment_collection_id: paymentCollection.id,
            })

            expect(sessions).toHaveLength(1)
            expect(sessions[0].id).not.toEqual(paymentSession.id)
            expect(sessions[0]).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                amount: 5000,
                currency_code: "dkk",
              })
            )
            expect(updatedPaymentCollection).toEqual(
              expect.objectContaining({
                id: paymentCollection.id,
                amount: 5000,
              })
            )
          })
        })
      })

      describe("refreshCartShippingMethodsWorkflow", () => {
        it("should refresh the cart's shipping methods after waiting for its lock", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            sales_channel_id: salesChannel.id,
            items: [{ quantity: 1, unit_price: 5000, title: "Test item" }],
          })

          await runWhileCartIsLocked(
            cart.id,
            () =>
              refreshCartShippingMethodsWorkflow(appContainer).run({
                input: { cart_id: cart.id },
              }),
            () =>
              cartModuleService.addShippingMethods(cart.id, [
                {
                  name: "Unavailable option",
                  amount: 1000,
                  shipping_option_id: "so_unavailable",
                },
              ])
          )

          const shippingMethods = await cartModuleService.listShippingMethods({
            cart_id: cart.id,
          })

          expect(shippingMethods).toEqual([])
        })
      })

      describe("AddShippingMethodToCartWorkflow", () => {
        let cart
        let shippingProfile
        let fulfillmentSet
        let priceSet
        let region
        let stockLocation

        beforeEach(async () => {
          region = (
            await api.post(
              "/admin/regions",
              {
                name: "test-region",
                currency_code: "usd",
                countries: ["us"],
              },
              adminHeaders
            )
          ).data.region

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

          shippingProfile = (
            await api.post(
              `/admin/shipping-profiles`,
              { name: "Test", type: "default" },
              adminHeaders
            )
          ).data.shipping_profile

          const fulfillmentSets = (
            await api.post(
              `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
              {
                name: "Test",
                type: "test-type",
              },
              adminHeaders
            )
          ).data.stock_location.fulfillment_sets

          fulfillmentSet = (
            await api.post(
              `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
              {
                name: "Test",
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

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
              },
              storeHeaders
            )
          ).data.cart

          await api.post(
            "/admin/price-preferences",
            {
              attribute: "currency_code",
              value: "usd",
              is_tax_inclusive: true,
            },
            adminHeaders
          )
        })

        it("should add shipping method to cart", async () => {
          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Test shipping option",
                service_zone_id: fulfillmentSet.service_zones[0].id,
                shipping_profile_id: shippingProfile.id,
                provider_id: "manual_test-provider",
                price_type: "flat",
                type: {
                  label: "Test type",
                  description: "Test description",
                  code: "test-code",
                },
                prices: [{ amount: 3000, currency_code: "usd" }],
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "is_return",
                    value: "false",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "enabled_in_store",
                    value: "true",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          await addShippingMethodToCartWorkflow(appContainer).run({
            input: {
              options: [{ id: shippingOption.id }],
              cart_id: cart.id,
            },
          })

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              shipping_methods: [
                expect.objectContaining({
                  amount: 3000,
                  is_tax_inclusive: true,
                }),
              ],
            })
          )
        })

        it("should add shipping method to cart using custom rules to fetch", async () => {
          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Test shipping option 1",
                service_zone_id: fulfillmentSet.service_zones[0].id,
                shipping_profile_id: shippingProfile.id,
                provider_id: "manual_test-provider",
                price_type: "flat",
                type: {
                  label: "Test type",
                  description: "Test description",
                  code: "test-code",
                },
                prices: [{ amount: 3_000, currency_code: "usd" }],
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "is_return",
                    value: "false",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "enabled_in_store",
                    value: "true",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "customer_status",
                    value: "vip",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          setShippingOptionsContextHook = function () {
            return new StepResponse({
              customer_status: "vip",
            })
          }

          await addShippingMethodToCartWorkflow(appContainer).run({
            input: {
              options: [{ id: shippingOption.id }],
              cart_id: cart.id,
            },
          })

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              currency_code: "usd",
              shipping_methods: [
                expect.objectContaining({
                  amount: 3_000,
                  is_tax_inclusive: true,
                }),
              ],
            })
          )
        })

        it("should throw error when shipping option is not valid", async () => {
          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Test shipping option",
                service_zone_id: fulfillmentSet.service_zones[0].id,
                shipping_profile_id: shippingProfile.id,
                provider_id: "manual_test-provider",
                price_type: "flat",
                type: {
                  label: "Test type",
                  description: "Test description",
                  code: "test-code",
                },
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "shipping_address.city",
                    value: "sf",
                  },
                ],
                prices: [{ amount: 3000, currency_code: "usd" }],
              },
              adminHeaders
            )
          ).data.shipping_option

          const { errors } = await addShippingMethodToCartWorkflow(
            appContainer
          ).run({
            input: { options: [{ id: shippingOption.id }], cart_id: cart.id },
            throwOnError: false,
          })

          // Rules are setup only for Germany, this should throw an error
          expect(errors).toEqual([
            expect.objectContaining({
              error: expect.objectContaining({
                message: `Shipping Options are invalid for cart.`,
                type: "invalid_data",
              }),
            }),
          ])
        })

        it("should throw error when shipping option is not present in the db", async () => {
          const { errors } = await addShippingMethodToCartWorkflow(
            appContainer
          ).run({
            input: {
              options: [{ id: "does-not-exist" }],
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          // Rules are setup only for Berlin, this should throw an error
          expect(errors).toEqual([
            expect.objectContaining({
              error: expect.objectContaining({
                message: "Shipping Options are invalid for cart.",
                type: "invalid_data",
              }),
            }),
          ])
        })

        it("should add shipping method with custom data", async () => {
          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Test shipping option",
                service_zone_id: fulfillmentSet.service_zones[0].id,
                shipping_profile_id: shippingProfile.id,
                provider_id: "manual_test-provider",
                price_type: "flat",
                type: {
                  label: "Test type",
                  description: "Test description",
                  code: "test-code",
                },
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "is_return",
                    value: "false",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "enabled_in_store",
                    value: "true",
                  },
                ],
                prices: [{ amount: 3000, currency_code: "usd" }],
              },
              adminHeaders
            )
          ).data.shipping_option

          await addShippingMethodToCartWorkflow(appContainer).run({
            input: {
              options: [{ id: shippingOption.id, data: { test: "test" } }],
              cart_id: cart.id,
            },
          })

          cart = (
            await api.get(
              `/store/carts/${cart.id}?fields=+shipping_methods.data`,
              storeHeaders
            )
          ).data.cart

          expect(normalizeBigNumbers(cart)).toEqual(
            expect.objectContaining({
              id: cart.id,
              shipping_methods: [
                expect.objectContaining({
                  amount: 3000,
                  is_tax_inclusive: true,
                  data: { test: "test" },
                  shipping_option_id: shippingOption.id,
                }),
              ],
            })
          )
        })
      })

      describe("listShippingOptionsForCartWorkflow", () => {
        let cart
        let shippingProfile
        let fulfillmentSet
        let region
        let stockLocation

        beforeEach(async () => {
          region = (
            await api.post(
              "/admin/regions",
              {
                name: "test-region",
                currency_code: "usd",
                countries: ["us"],
              },
              adminHeaders
            )
          ).data.region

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

          shippingProfile = (
            await api.post(
              `/admin/shipping-profiles`,
              { name: "Test", type: "default" },
              adminHeaders
            )
          ).data.shipping_profile

          const fulfillmentSets = (
            await api.post(
              `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
              {
                name: "Test",
                type: "test-type",
              },
              adminHeaders
            )
          ).data.stock_location.fulfillment_sets

          fulfillmentSet = (
            await api.post(
              `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
              {
                name: "Test",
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

          cart = (
            await api.post(
              `/store/carts`,
              {
                currency_code: "usd",
                region_id: region.id,
                sales_channel_id: salesChannel.id,
              },
              storeHeaders
            )
          ).data.cart

          await api.post(
            "/admin/price-preferences",
            {
              attribute: "currency_code",
              value: "usd",
              is_tax_inclusive: true,
            },
            adminHeaders
          )
        })

        it("should list shipping options for cart", async () => {
          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Test shipping option",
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
                    amount: 3000,
                    currency_code: "usd",
                  },
                ],
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "is_return",
                    value: "false",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "enabled_in_store",
                    value: "true",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart

          const { result } = await listShippingOptionsForCartWorkflow(
            appContainer
          ).run({ input: { cart_id: cart.id } })

          expect(result).toEqual([
            expect.objectContaining({
              amount: 3000,
              id: shippingOption.id,
            }),
          ])
        })

        it("should exclude return shipping options for cart by default", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          let cart = await cartModuleService.createCarts({
            currency_code: "usd",
            region_id: region.id,
            sales_channel_id: salesChannel.id,
            shipping_address: {
              country_code: "us",
            },
          })

          const shippingOption = await fulfillmentModule.createShippingOptions([
            {
              name: "Return shipping option",
              service_zone_id: fulfillmentSet.service_zones[0].id,
              shipping_profile_id: shippingProfile.id,
              provider_id: "manual_test-provider",
              rules: [
                {
                  operator: RuleOperator.EQ,
                  attribute: "is_return",
                  value: "true",
                },
              ],
              price_type: "flat",
              type: {
                label: "Test type",
                description: "Test description",
                code: "test-code",
              },
            },
            {
              name: "Test shipping option",
              service_zone_id: fulfillmentSet.service_zones[0].id,
              shipping_profile_id: shippingProfile.id,
              provider_id: "manual_test-provider",
              price_type: "flat",
              type: {
                label: "Test type",
                description: "Test description",
                code: "test-code",
              },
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

          const priceSetTwo = await pricingModule.createPriceSets({
            prices: [
              {
                amount: 3000,
                currency_code: "usd",
              },
            ],
          })

          await remoteLink.create([
            {
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: salesChannel.id,
              },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: stockLocation.id,
              },
            },
            {
              [Modules.STOCK_LOCATION]: {
                stock_location_id: stockLocation.id,
              },
              [Modules.FULFILLMENT]: {
                fulfillment_set_id: fulfillmentSet.id,
              },
            },
            {
              [Modules.FULFILLMENT]: {
                shipping_option_id: shippingOption.find(
                  (o) => o.name === "Test shipping option"
                )?.id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSet.id,
              },
            },
            {
              [Modules.FULFILLMENT]: {
                shipping_option_id: shippingOption.find(
                  (o) => o.name === "Return shipping option"
                )?.id,
              },
              [Modules.PRICING]: {
                price_set_id: priceSetTwo.id,
              },
            },
          ])

          cart = await cartModuleService.retrieveCart(cart.id, {
            select: ["id"],
            relations: ["shipping_address"],
          })

          const { result } = await listShippingOptionsForCartWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
            },
          })

          expect(result.length).toEqual(1)
          expect(result).toEqual([
            expect.objectContaining({
              name: "Test shipping option",
            }),
          ])
        })

        it("should list no shipping options for cart, if sales channel is not associated with location", async () => {
          const salesChannel = await scModuleService.createSalesChannels({
            name: "Webshop",
          })

          await api.post(
            `/store/carts/${cart.id}`,
            { sales_channel_id: salesChannel.id },
            storeHeaders
          )

          await api.post(
            `/admin/shipping-options`,
            {
              name: "Test shipping option",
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
                  amount: 3000,
                  currency_code: "usd",
                },
              ],
              rules: [
                {
                  operator: RuleOperator.EQ,
                  attribute: "is_return",
                  value: "false",
                },
                {
                  operator: RuleOperator.EQ,
                  attribute: "enabled_in_store",
                  value: "true",
                },
              ],
            },
            adminHeaders
          )

          cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
            .cart

          const { result } = await listShippingOptionsForCartWorkflow(
            appContainer
          ).run({
            input: { cart_id: cart.id },
          })

          expect(result).toEqual([])
        })

        it("should not flag insufficient_inventory for a pickup option when item has allow_backorder=true and zero stock", async () => {
          const [product] = await productModule.createProducts([
            {
              title: "Backorder pickup product",
              status: ProductStatus.PUBLISHED,
              variants: [
                {
                  title: "Variant",
                  manage_inventory: true,
                  allow_backorder: true,
                },
              ],
            },
          ])

          const inventoryItem = (
            await api.post(
              `/admin/inventory-items`,
              {
                sku: "backorder-pickup-1",
                location_levels: [
                  {
                    location_id: stockLocation.id,
                    stocked_quantity: 0,
                  },
                ],
              },
              adminHeaders
            )
          ).data.inventory_item

          const variantPriceSet = await pricingModule.createPriceSets({
            prices: [{ amount: 1000, currency_code: "usd" }],
          })

          await remoteLink.create([
            {
              [Modules.PRODUCT]: { variant_id: product.variants[0].id },
              [Modules.PRICING]: { price_set_id: variantPriceSet.id },
            },
            {
              [Modules.PRODUCT]: { variant_id: product.variants[0].id },
              [Modules.INVENTORY]: { inventory_item_id: inventoryItem.id },
            },
          ])

          const shippingOption = (
            await api.post(
              `/admin/shipping-options`,
              {
                name: "Pickup at location",
                service_zone_id: fulfillmentSet.service_zones[0].id,
                shipping_profile_id: shippingProfile.id,
                provider_id: "manual_test-provider",
                price_type: "flat",
                type: {
                  label: "Pickup",
                  description: "Pickup at location",
                  code: "pickup",
                },
                prices: [
                  {
                    amount: 3000,
                    currency_code: "usd",
                  },
                ],
                rules: [
                  {
                    operator: RuleOperator.EQ,
                    attribute: "is_return",
                    value: "false",
                  },
                  {
                    operator: RuleOperator.EQ,
                    attribute: "enabled_in_store",
                    value: "true",
                  },
                ],
              },
              adminHeaders
            )
          ).data.shipping_option

          await addToCartWorkflow(appContainer).run({
            input: {
              cart_id: cart.id,
              items: [{ variant_id: product.variants[0].id, quantity: 1 }],
            },
          })

          const { result } = await listShippingOptionsForCartWorkflow(
            appContainer
          ).run({ input: { cart_id: cart.id } })

          // The backorder-enabled variant is treated as available even at
          // stocked_quantity 0, so the pickup option must NOT be flagged
          // insufficient_inventory. Without the fix this returns true and
          // the customer cannot select pickup for the backorder item.
          expect(result).toEqual([
            expect.objectContaining({
              id: shippingOption.id,
              insufficient_inventory: false,
            }),
          ])
        })

        describe("setPricingContext hook", () => {
          it("should use context provided by the hook", async () => {
            const shippingOption = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "Test shipping option",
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
                      amount: 3000,
                      currency_code: "usd",
                    },
                  ],
                  rules: [
                    {
                      operator: RuleOperator.EQ,
                      attribute: "is_return",
                      value: "false",
                    },
                    {
                      operator: RuleOperator.EQ,
                      attribute: "enabled_in_store",
                      value: "true",
                    },
                  ],
                },
                adminHeaders
              )
            ).data.shipping_option

            cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
              .cart

            setPricingContextHook = function (input) {
              expect(input.cart.id).toEqual(cart.id)
              return new StepResponse({
                unit_price: 100,
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let pricingContext: any
            const originalFn = pricingModule.listPriceSets.bind(pricingModule)
            pricingModule.listPriceSets = function () {
              pricingContext = { ...arguments[0].context }
              return originalFn.bind(pricingModule)(...arguments)
            }

            const { result } = await listShippingOptionsForCartWorkflow(
              appContainer
            ).run({ input: { cart_id: cart.id } })

            setPricingContextHook = undefined
            pricingModule.listPriceSets = originalFn

            expect(pricingContext).toEqual(
              expect.objectContaining({
                unit_price: 100,
              })
            )

            expect(result).toEqual([
              expect.objectContaining({
                amount: 3000,
                id: shippingOption.id,
              }),
            ])
          })

          it("should not be able to override the 'customer_id', 'region_id', and the 'currency_code' from the setPricingContext hook", async () => {
            const shippingOption = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "Test shipping option",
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
                      amount: 3000,
                      currency_code: "usd",
                    },
                  ],
                  rules: [
                    {
                      operator: RuleOperator.EQ,
                      attribute: "is_return",
                      value: "false",
                    },
                    {
                      operator: RuleOperator.EQ,
                      attribute: "enabled_in_store",
                      value: "true",
                    },
                  ],
                },
                adminHeaders
              )
            ).data.shipping_option

            cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
              .cart

            setPricingContextHook = function (input) {
              expect(input.cart.id).toEqual(cart.id)
              return new StepResponse({
                unit_price: 200,
                currency_code: "inr",
                customer_id: "1",
                region_id: "1",
              })
            }

            /**
             * Tried jest, but for some reasons it is not able to provide
             * correct arguments passed to the function
             */
            let pricingContext: any
            const originalFn = pricingModule.listPriceSets.bind(pricingModule)
            pricingModule.listPriceSets = function () {
              pricingContext = { ...arguments[0].context }
              return originalFn.bind(pricingModule)(...arguments)
            }

            const { result } = await listShippingOptionsForCartWorkflow(
              appContainer
            ).run({ input: { cart_id: cart.id } })

            setPricingContextHook = undefined
            pricingModule.listPriceSets = originalFn

            expect(pricingContext).toEqual(
              expect.objectContaining({
                unit_price: 200,
                region_id: cart.region_id,
                customer_id: cart.customer_id,
                currency_code: "usd",
              })
            )

            expect(result).toEqual([
              expect.objectContaining({
                amount: 3000,
                id: shippingOption.id,
              }),
            ])
          })
        })

        describe("setShippingOptionsContext hook", () => {
          it("should use context provided by the hook", async () => {
            const shippingOption = (
              await api.post(
                `/admin/shipping-options`,
                {
                  name: "Test shipping option",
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
                      amount: 3000,
                      currency_code: "usd",
                    },
                  ],
                  rules: [
                    {
                      operator: RuleOperator.EQ,
                      attribute: "is_return",
                      value: "false",
                    },
                    {
                      operator: RuleOperator.EQ,
                      attribute: "enabled_in_store",
                      value: "true",
                    },
                    {
                      operator: RuleOperator.EQ,
                      attribute: "customer_status",
                      value: "vip",
                    },
                  ],
                },
                adminHeaders
              )
            ).data.shipping_option

            cart = (await api.get(`/store/carts/${cart.id}`, storeHeaders)).data
              .cart

            setShippingOptionsContextHook = function () {
              return new StepResponse({
                customer_status: "vip",
              })
            }

            const { result: result1 } =
              await listShippingOptionsForCartWorkflow(appContainer).run({
                input: { cart_id: cart.id },
              })

            expect(result1).toHaveLength(1)
            expect(result1[0].name).toEqual(shippingOption.name)

            setShippingOptionsContextHook = undefined

            const { result: result2 } =
              await listShippingOptionsForCartWorkflow(appContainer).run({
                input: { cart_id: cart.id },
              })

            expect(result2).toHaveLength(0)
          })
        })
      })

      describe("updateTaxLinesWorkflow", () => {
        it("should include shipping address metadata in tax calculation context", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            shipping_address: {
              metadata: {
                testing_tax: true,
              },
            },
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          const { transaction } = await updateTaxLinesWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          expect(
            (transaction.getContext().invoke["fetch-cart"].output.output as any)
              .data.shipping_address.metadata
          ).toEqual({
            testing_tax: true,
          })
        })

        it("should include shipping method id and name in tax calculation context", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            shipping_address: {
              country_code: "dk",
            },
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          await cartModuleService.addShippingMethods(cart.id, [
            {
              name: "Standard Shipping",
              amount: 1000,
              shipping_option_id: "so_test_option",
            },
          ])

          const { transaction } = await updateTaxLinesWorkflow(
            appContainer
          ).run({
            input: {
              cart_id: cart.id,
            },
            throwOnError: false,
          })

          const fetchedCart = (
            transaction.getContext().invoke["fetch-cart"].output.output as any
          ).data

          expect(fetchedCart.shipping_methods).toHaveLength(1)
          expect(fetchedCart.shipping_methods[0].id).toBeDefined()
          expect(fetchedCart.shipping_methods[0].name).toBeDefined()
          expect(fetchedCart.shipping_methods[0].name).toEqual(
            "Standard Shipping"
          )
        })

        describe("compensation", () => {
          let cartId: string

          beforeEach(async () => {
            const taxModule = appContainer.resolve(Modules.TAX)

            const region = await regionModuleService.createRegions({
              name: "North America",
              currency_code: "usd",
              countries: ["us", "ca"],
            })

            await taxModule.createTaxRegions({
              country_code: "us",
              provider_id: "tp_system",
              default_tax_rate: { name: "US tax", code: "us-tax", rate: 10 },
            })

            const cart = await cartModuleService.createCarts({
              currency_code: "usd",
              region_id: region.id,
              sales_channel_id: salesChannel.id,
              shipping_address: { country_code: "us" },
              items: [
                { quantity: 1, unit_price: 5000, title: "First item" },
                { quantity: 1, unit_price: 3000, title: "Second item" },
              ],
            })

            await cartModuleService.addShippingMethods(cart.id, [
              {
                name: "Standard Shipping",
                amount: 1000,
                shipping_option_id: "so_test_option",
              },
            ])

            cartId = cart.id
          })

          const retrieveTaxLineRates = async () => {
            const cart = await cartModuleService.retrieveCart(cartId, {
              relations: ["items.tax_lines", "shipping_methods.tax_lines"],
            })

            return {
              items: cart.items!.map((item) =>
                item.tax_lines!.map((taxLine) => taxLine.rate)
              ),
              shipping_methods: cart.shipping_methods!.map((method) =>
                method.tax_lines!.map((taxLine) => taxLine.rate)
              ),
            }
          }

          it("should restore the tax lines when the failed update removed all of them", async () => {
            await updateTaxLinesWorkflow(appContainer).run({
              input: { cart_id: cartId },
            })

            const expectedRates = {
              items: [[10], [10]],
              shipping_methods: [[10]],
            }
            expect(await retrieveTaxLineRates()).toEqual(expectedRates)

            await cartModuleService.updateCarts(cartId, {
              shipping_address: { country_code: "ca" },
            })

            const workflow = await failAfterWorkflow(
              updateTaxLinesWorkflow,
              "test-update-tax-lines-then-fail",
              "Simulated failure"
            )

            const { errors } = await workflow.run({
              input: { cart_id: cartId },
              throwOnError: false,
            })

            expect(errors?.[0].error.message).toEqual("Simulated failure")
            expect(await retrieveTaxLineRates()).toEqual(expectedRates)
          })

          it("should restore the item tax lines when a cart update to an untaxed country fails", async () => {
            await updateTaxLinesWorkflow(appContainer).run({
              input: { cart_id: cartId },
            })

            const workflow = await failAfterWorkflow(
              updateCartWorkflow,
              "test-update-cart-untaxed-country-then-fail",
              "Simulated failure"
            )

            const { errors } = await workflow.run({
              input: {
                id: cartId,
                shipping_address: { country_code: "ca" },
              },
              throwOnError: false,
            })

            expect(errors?.[0].error.message).toEqual("Simulated failure")

            const cart = await cartModuleService.retrieveCart(cartId, {
              relations: ["shipping_address"],
            })

            expect(cart.shipping_address!.country_code).toEqual("us")
            expect((await retrieveTaxLineRates()).items).toEqual([[10], [10]])
          })
        })
      })

      describe("createCartCreditLinesWorkflow", () => {
        it("should create credit lines for a cart", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            shipping_address: {
              metadata: {
                testing_tax: true,
              },
            },
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          const { result: creditLines } =
            await createCartCreditLinesWorkflow.run({
              input: [
                {
                  cart_id: cart.id,
                  amount: 1000,
                  reference: "test",
                  reference_id: "test",
                  metadata: {
                    test: "metadata",
                  },
                },
              ],
              container: appContainer,
            })

          expect(creditLines).toEqual([
            expect.objectContaining({
              cart_id: cart.id,
              reference: "test",
              reference_id: "test",
              amount: 1000,
              metadata: {
                test: "metadata",
              },
            }),
          ])
        })
      })

      describe("deleteCartCreditLinesWorkflow", () => {
        it("should delete credit lines from a cart", async () => {
          const cart = await cartModuleService.createCarts({
            currency_code: "dkk",
            region_id: defaultRegion.id,
            shipping_address: {
              metadata: {
                testing_tax: true,
              },
            },
            items: [
              {
                quantity: 1,
                unit_price: 5000,
                title: "Test item",
              },
            ],
          })

          const {
            result: [creditLine],
          } = await createCartCreditLinesWorkflow.run({
            input: [
              {
                cart_id: cart.id,
                amount: 1000,
                reference: "test",
                reference_id: "test",
                metadata: {
                  test: "metadata",
                },
              },
            ],
            container: appContainer,
          })

          const { result } = await deleteCartCreditLinesWorkflow.run({
            input: { id: [creditLine.id] },
            container: appContainer,
          })

          const { data: creditLines } = await query.graph({
            entity: "credit_line",
            filters: {
              id: creditLine.id,
            },
            fields: ["id"],
          })

          expect(creditLines).toEqual([])
        })
      })
    })
  },
})
