import {
  BigNumberInput,
  CartDTO,
  CartLineItemDTO,
  CreateCartCreateLineItemDTO,
  CustomerDTO,
  OrderWorkflow,
  ProductVariantDTO,
  RegionDTO,
  UpdateLineItemDTO,
  UpdateLineItemWithSelectorDTO,
} from "@medusajs/framework/types"
import {
  filterObjectByKeys,
  isDefined,
  MedusaError,
  ProductStatus,
  simpleHash,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "../../common"
import { getVariantPriceSetsStep } from "../steps"
import {
  cartFieldsForPricingContext,
  productVariantsCacheTags,
  productVariantsFields,
} from "../utils/fields"
import {
  prepareLineItemData,
  PrepareLineItemDataInput,
} from "../utils/prepare-line-item-data"

interface GetVariantsAndItemsWithPricesWorkflowInput {
  cart: Partial<CartDTO> & {
    region?: Partial<RegionDTO>
    region_id?: string
    customer?: Partial<CustomerDTO>
    customer_id?: string
  }
  items?: Partial<
    | CreateCartCreateLineItemDTO
    | CartLineItemDTO
    | OrderWorkflow.OrderAddLineItemWorkflowInput["items"][number]
  >[]
  setPricingContextResult: object
  variants?: {
    id?: string[]
    fields?: string[]
  }
}

type GetVariantsAndItemsWithPricesWorkflowOutput = {
  // The variant can depend on the requested fields and therefore the caller will know better
  variants: (Partial<ProductVariantDTO> & {
    calculated_price: {
      calculated_price: {
        price_list_type: string
      }
      is_calculated_price_tax_inclusive: boolean
      original_amount: BigNumberInput
      calculated_amount: BigNumberInput
    }
  })[]
  lineItems: UpdateLineItemWithSelectorDTO[]
}

interface PrepareVariantsAndItemsWithPricesStepInput {
  cart: GetVariantsAndItemsWithPricesWorkflowInput["cart"]
  items: GetVariantsAndItemsWithPricesWorkflowInput["items"]
  variantsData: any[]
  calculatedPriceSets: Record<string, any>
}

/**
 * This step builds the line items (with calculated prices) and the variants for
 * a cart, attaching each variant's calculated price. It throws an error if a
 * referenced variant doesn't exist / belongs to an unpublished product, or if a
 * variant has no price.
 */
export const prepareVariantsAndItemsWithPricesStep = createStep(
  "prepare-variants-and-items-with-prices",
  async ({
    cart,
    items: inputItems,
    variantsData,
    calculatedPriceSets,
  }: PrepareVariantsAndItemsWithPricesStepInput) => {
    const priceNotFound: string[] = []
    const variantNotFoundOrPublished: string[] = []

    // Index the variants by id so the per-item lookup below is O(1) instead of a
    // `variantsData.find` scan. A cart refresh runs this for every line item, so the
    // scan made the step O(items x variants) on carts with many lines. First match
    // wins, mirroring `find`.
    const variantsById = new Map<string, any>()
    for (const variant of variantsData) {
      if (!variantsById.has(variant.id)) {
        variantsById.set(variant.id, variant)
      }
    }

    const items = (inputItems ?? cart.items ?? []).map((item) => {
      const item_ = item as any
      const idLike =
        (item as CartLineItemDTO).id ?? simpleHash(JSON.stringify(item))
      let calculatedPriceSet = calculatedPriceSets[idLike]
      if (!calculatedPriceSet) {
        calculatedPriceSet = calculatedPriceSets[item_.variant_id!]
      }

      const isCustomPrice = item_.is_custom_price ?? isDefined(item?.unit_price)

      if (!calculatedPriceSet && item_.variant_id && !isCustomPrice) {
        priceNotFound.push(item_.variant_id)
      }

      const variant = variantsById.get(item.variant_id!)
      if (
        (item.variant_id && !variant) || // variant specified but doesn't exist
        (variant &&
          (!variant?.product?.status ||
            variant.product.status !== ProductStatus.PUBLISHED)) // variant exists but product is not published
      ) {
        variantNotFoundOrPublished.push(item_.variant_id)
      }

      if (variant) {
        variant.calculated_price = calculatedPriceSet
      }

      const input: PrepareLineItemDataInput = {
        item: item_,
        variant: variant,
        cartId: cart.id,
        unitPrice: item_.unit_price,
        isTaxInclusive:
          item_.is_tax_inclusive ??
          calculatedPriceSet?.is_calculated_price_tax_inclusive,
        isCustomPrice: isCustomPrice,
      }

      const isRepricedCartItem =
        !inputItems && !!variant && !isCustomPrice && !!calculatedPriceSet

      if (variant && !isCustomPrice && calculatedPriceSet) {
        input.unitPrice = calculatedPriceSet.calculated_amount
        input.isTaxInclusive =
          calculatedPriceSet.is_calculated_price_tax_inclusive
      }

      if (isRepricedCartItem) {
        input.item = { ...item_, compare_at_unit_price: undefined }
      }

      const preparedItem = prepareLineItemData(input)

      if (isRepricedCartItem) {
        preparedItem.compare_at_unit_price ??= null
      }

      return {
        selector: { id: (item_ as CartLineItemDTO).id },
        data: preparedItem as Partial<UpdateLineItemDTO>,
      }
    })

    if (variantNotFoundOrPublished.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Variants ${variantNotFoundOrPublished.join(
          ", "
        )} do not exist or belong to a product that is not published`
      )
    }
    if (priceNotFound.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Variants with IDs ${priceNotFound.join(", ")} do not have a price`
      )
    }

    const result: GetVariantsAndItemsWithPricesWorkflowOutput = {
      variants: variantsData,
      lineItems: items,
    }
    return new StepResponse(result)
  }
)

export const getVariantsAndItemsWithPricesId =
  "get-variant-items-with-prices-workflow"
/**
 * This workflow retrieves product variants and cart line items with their
 * calculated prices. It's used as a sub-workflow when adding items to a cart
 * or refreshing cart prices to attach up-to-date pricing context to each line
 * item.
 *
 * @example
 * const { result } = await getVariantsAndItemsWithPrices(container)
 *   .run({
 *     input: {
 *       cart: { id: "cart_123", items: [] },
 *       setPricingContextResult: {},
 *     },
 *   })
 *
 * @summary
 *
 * Retrieve variants and line items with their calculated prices.
 */
export const getVariantsAndItemsWithPrices = createWorkflow(
  getVariantsAndItemsWithPricesId,
  (
    input: WorkflowData<GetVariantsAndItemsWithPricesWorkflowInput>
  ): WorkflowResponse<GetVariantsAndItemsWithPricesWorkflowOutput> => {
    const variantIds = transform({ input }, (data): string[] => {
      if (data.input.variants?.id) {
        return data.input.variants.id
      }

      return Array.from(
        new Set(
          (data.input.cart.items ?? data.input.items ?? []).map(
            (i) => i.variant_id
          )
        )
      ).filter((v): v is string => !!v)
    })

    const cartPricingContext = transform(
      {
        cart: input.cart,
        items: input.items,
        setPricingContextResult: input.setPricingContextResult,
      },
      (
        data
      ): {
        id: string
        variantId: string
        context: Record<string, unknown>
      }[] => {
        const cart = data.cart
        const baseContext = {
          ...filterObjectByKeys(cart, cartFieldsForPricingContext),
          customer: cart.customer,
          region: cart.region,
          ...(data.setPricingContextResult ? data.setPricingContextResult : {}),
          currency_code: cart.currency_code ?? cart.region?.currency_code,
          region_id: cart.region_id,
          customer_id: cart.customer_id,
        }

        return (data.items ?? cart.items ?? [])
          .filter((i) => i.variant_id)
          .map((item) => {
            const idLike =
              (item as CartLineItemDTO).id ?? simpleHash(JSON.stringify(item))
            return {
              id: idLike,
              variantId: item.variant_id!,
              context: {
                ...baseContext,
                quantity: item.quantity,
                is_custom_price: !!item.unit_price,
              },
            }
          })
      }
    )

    const variantQueryFields = transform(
      { variants: input.variants },
      (data) => {
        return data.variants?.fields ?? productVariantsFields
      }
    )

    const { data: variantsData } = useQueryGraphStep({
      entity: "variants",
      fields: variantQueryFields,
      filters: {
        id: variantIds,
      },
      options: {
        cache: {
          tags: productVariantsCacheTags,
          computeAutomaticTags: true,
        },
      },
    }).config({ name: "fetch-variants" })

    const calculatedPriceSets = getVariantPriceSetsStep({
      data: cartPricingContext,
    })

    const variantsItemsWithPrices = prepareVariantsAndItemsWithPricesStep({
      cart: input.cart,
      items: input.items,
      variantsData,
      calculatedPriceSets,
    })

    return new WorkflowResponse(variantsItemsWithPrices)
  }
)
