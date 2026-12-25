import { MedusaContainer } from "@medusajs/framework"
import { createContainer } from "@medusajs/framework/awilix"
import { PriceListType, ProductStatus } from "@medusajs/framework/utils"
import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { prepareVariantsAndItemsWithPricesStep } from "../get-variants-and-items-with-prices"

const testPrepareVariantsAndItemsWithPricesWorkflow = createWorkflow(
  "test-prepare-variants-and-items-with-prices-step",
  (input: any) => {
    const res = prepareVariantsAndItemsWithPricesStep(input)
    return new WorkflowResponse(res)
  }
)

const buildVariant = () => ({
  id: "variant_1",
  title: "Variant",
  product: {
    id: "prod_1",
    title: "Product",
    status: ProductStatus.PUBLISHED,
  },
})

const buildPriceSet = (
  calculated: number,
  original: number,
  priceListType: string | null
) => ({
  calculated_amount: calculated,
  original_amount: original,
  is_calculated_price_tax_inclusive: false,
  calculated_price: { price_list_type: priceListType },
})

const buildCart = (item: Record<string, unknown>) => ({
  id: "cart_1",
  items: [
    {
      id: "item_1",
      variant_id: "variant_1",
      quantity: 1,
      unit_price: 40,
      is_custom_price: false,
      ...item,
    },
  ],
})

describe("prepareVariantsAndItemsWithPricesStep", () => {
  let container: MedusaContainer

  beforeEach(() => {
    container = createContainer() as unknown as MedusaContainer
  })

  it("should clear the compare-at price of a cart line on refresh when the sale price no longer applies", async () => {
    const { result } = await testPrepareVariantsAndItemsWithPricesWorkflow(
      container
    ).run({
      input: {
        cart: buildCart({ compare_at_unit_price: 50 }),
        variantsData: [buildVariant()],
        calculatedPriceSets: { item_1: buildPriceSet(50, 50, null) },
      },
    })

    expect(result.lineItems[0].data.unit_price).toEqual(50)
    expect(result.lineItems[0].data.compare_at_unit_price).toBeNull()
  })

  it("should replace the compare-at price of a cart line on refresh when the original price changed", async () => {
    const { result } = await testPrepareVariantsAndItemsWithPricesWorkflow(
      container
    ).run({
      input: {
        cart: buildCart({ compare_at_unit_price: 50 }),
        variantsData: [buildVariant()],
        calculatedPriceSets: {
          item_1: buildPriceSet(40, 60, PriceListType.SALE),
        },
      },
    })

    expect(result.lineItems[0].data.unit_price).toEqual(40)
    expect(result.lineItems[0].data.compare_at_unit_price).toEqual(60)
  })

  it("should keep the compare-at price of a cart line with a custom price on refresh", async () => {
    const { result } = await testPrepareVariantsAndItemsWithPricesWorkflow(
      container
    ).run({
      input: {
        cart: buildCart({
          compare_at_unit_price: 50,
          unit_price: 30,
          is_custom_price: true,
        }),
        variantsData: [buildVariant()],
        calculatedPriceSets: { item_1: buildPriceSet(50, 50, null) },
      },
    })

    expect(result.lineItems[0].data.unit_price).toEqual(30)
    expect(result.lineItems[0].data.compare_at_unit_price).toEqual(50)
  })
})
