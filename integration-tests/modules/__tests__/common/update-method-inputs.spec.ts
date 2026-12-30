import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaContainer } from "@medusajs/types"
import { Modules } from "@medusajs/utils"

jest.setTimeout(100000)

type Case = {
  module: string
  model: string
  field: string
  values?: [any, any, any]
  create: (service: any) => Promise<{ id: string }[]>
}

const createServiceZones = async (service: any) => {
  const set = await service.createFulfillmentSets({
    name: "set",
    type: "shipping",
  })

  return await service.createServiceZones([
    { name: "zone 1", fulfillment_set_id: set.id },
    { name: "zone 2", fulfillment_set_id: set.id },
  ])
}

const createProductWithOption = async (service: any) =>
  await service.createProducts({
    title: "product",
    options: [{ title: "size", values: ["s", "m"] }],
  })

const productCase = (
  model: string,
  field: string,
  create: Case["create"]
): Case => ({ module: Modules.PRODUCT, model, field, create })

const cases: Case[] = [
  {
    module: Modules.REGION,
    model: "Regions",
    field: "name",
    create: (service) =>
      service.createRegions([
        { name: "region 1", currency_code: "usd" },
        { name: "region 2", currency_code: "usd" },
      ]),
  },
  {
    module: Modules.SALES_CHANNEL,
    model: "SalesChannels",
    field: "name",
    create: (service) =>
      service.createSalesChannels([{ name: "sc 1" }, { name: "sc 2" }]),
  },
  {
    module: Modules.STOCK_LOCATION,
    model: "StockLocations",
    field: "name",
    create: (service) =>
      service.createStockLocations([{ name: "loc 1" }, { name: "loc 2" }]),
  },
  {
    module: Modules.API_KEY,
    model: "ApiKeys",
    field: "title",
    create: async (service) => [
      await service.createApiKeys({
        title: "key 1",
        type: "publishable",
        created_by: "test",
      }),
      await service.createApiKeys({
        title: "key 2",
        type: "publishable",
        created_by: "test",
      }),
    ],
  },
  {
    module: Modules.PRICING,
    model: "PricePreferences",
    field: "value",
    create: (service) =>
      service.createPricePreferences([
        { attribute: "region_id", value: "1" },
        { attribute: "region_id", value: "2" },
      ]),
  },
  {
    module: Modules.PAYMENT,
    model: "PaymentCollections",
    field: "amount",
    values: [10, 20, 30],
    create: (service) =>
      service.createPaymentCollections([
        { currency_code: "usd", amount: 1 },
        { currency_code: "usd", amount: 2 },
      ]),
  },
  {
    module: Modules.ORDER,
    model: "ReturnReasons",
    field: "label",
    create: (service) =>
      service.createReturnReasons([
        { value: "reason-1", label: "reason 1" },
        { value: "reason-2", label: "reason 2" },
      ]),
  },
  productCase("Products", "title", (service) =>
    service.createProducts([{ title: "product 1" }, { title: "product 2" }])
  ),
  productCase("ProductVariants", "title", async (service) => {
    const product = await createProductWithOption(service)
    return await service.createProductVariants([
      { product_id: product.id, title: "s", options: { size: "s" } },
      { product_id: product.id, title: "m", options: { size: "m" } },
    ])
  }),
  productCase("ProductTags", "value", (service) =>
    service.createProductTags([{ value: "tag 1" }, { value: "tag 2" }])
  ),
  productCase("ProductTypes", "value", (service) =>
    service.createProductTypes([{ value: "type 1" }, { value: "type 2" }])
  ),
  productCase("ProductOptions", "title", (service) =>
    service.createProductOptions([
      { title: "size", values: ["s"] },
      { title: "color", values: ["red"] },
    ])
  ),
  productCase("ProductOptionValues", "value", async (service) => {
    const option = await service.createProductOptions({
      title: "size",
      values: ["s", "m"],
    })
    return option.values
  }),
  productCase("ProductCollections", "title", (service) =>
    service.createProductCollections([
      { title: "collection 1" },
      { title: "collection 2" },
    ])
  ),
  productCase("ProductCategories", "name", (service) =>
    service.createProductCategories([
      { name: "category 1" },
      { name: "category 2" },
    ])
  ),
  {
    module: Modules.FULFILLMENT,
    model: "ServiceZones",
    field: "name",
    create: createServiceZones,
  },
  {
    module: Modules.FULFILLMENT,
    model: "ShippingOptions",
    field: "name",
    create: async (service) => {
      const [zone] = await createServiceZones(service)
      const profile = await service.createShippingProfiles({
        name: "profile",
        type: "default",
      })
      const [provider] = await service.listFulfillmentProviders()
      const option = {
        price_type: "flat",
        service_zone_id: zone.id,
        shipping_profile_id: profile.id,
        provider_id: provider.id,
        type: { label: "type", description: "type", code: "type" },
      }

      return await service.createShippingOptions([
        { ...option, name: "option 1" },
        { ...option, name: "option 2" },
      ])
    },
  },
  {
    module: Modules.FULFILLMENT,
    model: "ShippingOptionTypes",
    field: "label",
    create: (service) =>
      service.createShippingOptionTypes([
        { label: "type 1", description: "type", code: "type-1" },
        { label: "type 2", description: "type", code: "type-2" },
      ]),
  },
  {
    module: Modules.FULFILLMENT,
    model: "ShippingProfiles",
    field: "name",
    create: (service) =>
      service.createShippingProfiles([
        { name: "profile 1", type: "default" },
        { name: "profile 2", type: "default" },
      ]),
  },
]

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    let container: MedusaContainer

    beforeEach(() => {
      container = getContainer()
    })

    describe.each(cases)(
      "update$model",
      ({ module, model, field, values = ["a", "b", "c"], create }) => {
        let service: any
        let first: { id: string }
        let second: { id: string }
        const [a, b, c] = values

        const update = (...args: any[]) => service[`update${model}`](...args)
        const read = async () => {
          const records = await service[`list${model}`]({
            id: [first.id, second.id],
          })

          return [first, second].map(
            ({ id }) => records.find((record) => record.id === id)[field]
          )
        }

        beforeEach(async () => {
          service = container.resolve(module)
          ;[first, second] = await create(service)
        })

        it("updates a single object", async () => {
          const [, secondValue] = await read()
          const result = await update({ id: first.id, [field]: a })

          expect(result).toEqual(
            expect.objectContaining({ id: first.id, [field]: a })
          )
          expect(await read()).toEqual([a, secondValue])
        })

        it("updates an array of objects", async () => {
          const result = await update([
            { id: first.id, [field]: a },
            { id: second.id, [field]: b },
          ])

          expect(result.map(({ id }) => id).sort()).toEqual(
            [first.id, second.id].sort()
          )
          expect(await read()).toEqual([a, b])
        })

        it("updates by selector and data objects", async () => {
          const [, secondValue] = await read()
          const result = await update({
            selector: { id: [first.id] },
            data: { [field]: a },
          })

          expect(result).toEqual([
            expect.objectContaining({ id: first.id, [field]: a }),
          ])
          expect(await read()).toEqual([a, secondValue])

          await update([
            { selector: { id: first.id }, data: { [field]: b } },
            { selector: { id: second.id }, data: { [field]: c } },
          ])
          expect(await read()).toEqual([b, c])
        })

        it("keeps supporting positional arguments", async () => {
          const result = await update(first.id, { [field]: a })
          expect(result.id).toEqual(first.id)

          await update({ id: second.id }, { [field]: b })
          expect(await read()).toEqual([a, b])
        })

        it("rejects an unknown id, a missing id, and a missing selector", async () => {
          const before = await read()

          await expect(
            update([{ id: "missing", [field]: a }])
          ).rejects.toThrow()
          await expect(update({ id: "missing", [field]: a })).rejects.toThrow()
          await expect(update([{ [field]: a }])).rejects.toThrow("selector")
          await expect(
            update({ selector: undefined, data: { [field]: a } })
          ).rejects.toThrow("selector")

          expect(await read()).toEqual(before)
        })

        it.each([
          ["object", () => ({ id: first.id, [field]: a })],
          ["array", () => [{ id: first.id, [field]: a }]],
          [
            "selector",
            () => ({ selector: { id: first.id }, data: { [field]: a } }),
          ],
        ])("rolls back with the shared transaction (%s)", async (_, input) => {
          const before = await read()

          await expect(
            service.baseRepository_.transaction(async (transactionManager) => {
              await update(input(), { transactionManager })
              throw new Error("rollback")
            })
          ).rejects.toThrow("rollback")

          expect(await read()).toEqual(before)
        })
      }
    )

    describe("updatePriceSets", () => {
      it("replaces the prices with every input form", async () => {
        const service: any = container.resolve(Modules.PRICING)
        const [first, second] = await service.createPriceSets([
          { prices: [{ amount: 1, currency_code: "usd" }] },
          { prices: [{ amount: 2, currency_code: "usd" }] },
        ])
        const data = (amount: number) => ({
          prices: [{ amount, currency_code: "usd" }],
        })
        const read = async () => {
          const sets = await service.listPriceSets(
            { id: [first.id, second.id] },
            { relations: ["prices"] }
          )

          return [first, second].map(({ id }) =>
            sets.find((set) => set.id === id).prices.map(({ amount }) => amount)
          )
        }

        const single = await service.updatePriceSets({
          id: first.id,
          ...data(10),
        })
        expect(single.id).toEqual(first.id)
        expect(await read()).toEqual([[10], [2]])

        await service.updatePriceSets([
          { id: first.id, ...data(20) },
          { id: second.id, ...data(30) },
        ])
        expect(await read()).toEqual([[20], [30]])

        const matched = await service.updatePriceSets({
          selector: { id: [first.id] },
          data: data(40),
        })
        expect(matched.map(({ id }) => id)).toEqual([first.id])
        expect(await read()).toEqual([[40], [30]])

        await expect(
          service.updatePriceSets([{ id: "missing", ...data(50) }])
        ).rejects.toThrow()
      })
    })

    describe("updateProductOptions", () => {
      it("rejects making a global option exclusive with an array", async () => {
        const service: any = container.resolve(Modules.PRODUCT)
        const option = await service.createProductOptions({
          title: "size",
          values: ["s"],
          is_exclusive: false,
        })

        await expect(
          service.updateProductOptions([{ id: option.id, is_exclusive: true }])
        ).rejects.toThrow("from global to exclusive")
      })
    })
  },
})
