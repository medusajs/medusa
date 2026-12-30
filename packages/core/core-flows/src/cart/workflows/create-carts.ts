import {
  AdditionalData,
  ConfirmVariantInventoryWorkflowInputDTO,
  CreateCartDTO,
  CreateCartWorkflowInputDTO,
  CreateLineItemDTO,
} from "@medusajs/framework/types"
import {
  CartWorkflowEvents,
  deduplicate,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  createHook,
  createStep,
  createWorkflow,
  parallelize,
  StepResponse,
  transform,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { getTranslatedLineItemsStep } from "../../common"
import { emitEventStep } from "../../common/steps/emit-event"
import {
  createCartsStep,
  findOneOrAnyRegionStep,
  findOrCreateCustomerStep,
  findSalesChannelStep,
} from "../steps"
import { validateSalesChannelStep } from "../steps/validate-sales-channel"
import { copyCartAddress } from "../utils/copy-cart-address"
import { productVariantsFields } from "../utils/fields"
import { requiredVariantFieldsForInventoryConfirmation } from "../utils/prepare-confirm-inventory-input"
import { pricingContextResult } from "../utils/schemas"
import { confirmVariantInventoryWorkflow } from "./confirm-variant-inventory"
import { getVariantsAndItemsWithPrices } from "./get-variants-and-items-with-prices"
import { refreshPaymentCollectionForCartWorkflow } from "./refresh-payment-collection"
import { updateCartPromotionsWorkflow } from "./update-cart-promotions"
import { updateTaxLinesWorkflow } from "./update-tax-lines"

/**
 * The data to create the cart, along with custom data that's passed to the workflow's hooks.
 */
export type CreateCartWorkflowInput = CreateCartWorkflowInputDTO &
  AdditionalData

/**
 * The data to prepare the cart to create.
 */
export interface PrepareCartToCreateStepInput {
  /**
   * The cart creation input.
   */
  input: CreateCartWorkflowInput
  /**
   * The region the cart belongs to.
   */
  region: {
    id: string
    name?: string
    currency_code: string
    countries: { iso_2: string }[]
  } | null
  /**
   * The customer found or created for the cart, if any.
   */
  customerData: {
    customer?: { id: string; email: string } | null
  }
  /**
   * The sales channel the cart belongs to.
   */
  salesChannel: { id: string } | null
}

/**
 * This step prepares the data used to create a cart, resolving the cart's
 * currency, region, customer, sales channel, and a default shipping address
 * when the region has a single country. It throws an error if no region is
 * provided. An address passed by its ID is copied to a new address.
 */
export const prepareCartToCreateStep = createStep(
  "prepare-cart-to-create",
  async (data: PrepareCartToCreateStepInput, { container }) => {
    if (!data.region) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "No regions found")
    }

    // The cart's currency is dictated by its region. If the client provides a
    // currency_code, it must match the region's currency, otherwise the cart
    // (and the resulting order) could be priced in a currency that's decoupled
    // from the region it ships to.
    if (
      data.input.currency_code &&
      data.input.currency_code.toLowerCase() !==
        data.region.currency_code.toLowerCase()
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Currency code ${data.input.currency_code} does not match the region's currency code ${data.region.currency_code}`
      )
    }

    const data_ = {
      ...data.input,
      currency_code: data.input.currency_code ?? data.region.currency_code,
      region_id: data.region.id,
    }

    if (data.customerData.customer?.id) {
      data_.customer_id = data.customerData.customer.id
      data_.email = data.input?.email ?? data.customerData.customer.email
    }

    data_.sales_channel_id = data.salesChannel!.id

    for (const field of ["shipping_address", "billing_address"] as const) {
      const address = data.input[field]

      if (typeof address === "string") {
        data_[field] = await copyCartAddress(address, container)
      }
    }

    const shippingAddress = data_.shipping_address
    if (
      typeof shippingAddress === "object" &&
      shippingAddress?.country_code &&
      data.region.countries.length
    ) {
      const countryCode = shippingAddress.country_code.toLowerCase()
      const isInRegion = data.region.countries.some(
        (country) => country.iso_2.toLowerCase() === countryCode
      )

      if (!isInRegion) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Country with code ${shippingAddress.country_code} is not within region ${data.region.name}`
        )
      }
    }

    // If there is only one country in the region, we prepare a shipping address with that country's code.
    if (!data.input.shipping_address && data.region.countries.length === 1) {
      data_.shipping_address = {
        country_code: data.region.countries[0].iso_2,
      }
    }

    return new StepResponse(data_ as CreateCartDTO)
  }
)

export const createCartWorkflowId = "create-cart"
/**
 * This workflow creates and returns a cart. You can set the cart's items, region, customer, and other details. This workflow is executed by the
 * [Create Cart Store API Route](https://docs.medusajs.com/api/store/carts/create-cart).
 *
 * This workflow has a hook that allows you to perform custom actions on the created cart. You can see an example in [this guide](https://docs.medusajs.com/resources/commerce-modules/cart/extend#step-4-consume-cartcreated-workflow-hook).
 *
 * You can also use this workflow within your customizations or your own custom workflows, allowing you to wrap custom logic around cart creation.
 *
 * @example
 * const { result } = await createCartWorkflow(container)
 *   .run({
 *     input: {
 *       region_id: "reg_123",
 *       items: [
 *         {
 *           variant_id: "var_123",
 *           quantity: 1,
 *         }
 *       ],
 *       customer_id: "cus_123",
 *       additional_data: {
 *         external_id: "123"
 *       }
 *     }
 *   })
 *
 * @summary
 *
 * Create a cart specifying region, items, and more.
 *
 * @property hooks.validate - This hook is executed before all operations. You can consume this hook to perform any custom validation. If validation fails, you can throw an error to stop the workflow execution.
 * @property hooks.cartCreated - This hook is executed after a cart is created. You can consume this hook to perform custom actions on the created cart.
 * @property hooks.setPricingContext - This hook is executed after the cart is retrieved and before the line items are created. You can consume this hook to return any custom context useful for the prices retrieval of the variants to be added to the cart.
 *
 * For example, assuming you have the following custom pricing rule:
 *
 * ```json
 * {
 *   "attribute": "location_id",
 *   "operator": "eq",
 *   "value": "sloc_123",
 * }
 * ```
 *
 * You can consume the `setPricingContext` hook to add the `location_id` context to the prices calculation:
 *
 * ```ts
 * import { createCartWorkflow } from "@medusajs/medusa/core-flows";
 * import { StepResponse } from "@medusajs/workflows-sdk";
 *
 * createCartWorkflow.hooks.setPricingContext((
 *   { region, variantIds, salesChannel, customerData, additional_data }, { container }
 * ) => {
 *   return new StepResponse({
 *     location_id: "sloc_123", // Special price for in-store purchases
 *   });
 * });
 * ```
 *
 * The variants' prices will now be retrieved using the context you return.
 *
 * :::note
 *
 * Learn more about prices calculation context in the [Prices Calculation](https://docs.medusajs.com/resources/commerce-modules/pricing/price-calculation) documentation.
 *
 * :::
 */
export const createCartWorkflow = createWorkflow(
  createCartWorkflowId,
  (input: WorkflowData<CreateCartWorkflowInput>) => {
    const variantIds = transform({ input }, (data) => {
      return (data.input.items ?? [])
        .map((i) => i.variant_id)
        .filter((v): v is string => !!v)
    })

    const [salesChannel, region, customerData] = parallelize(
      findSalesChannelStep({
        salesChannelId: input.sales_channel_id,
      }),
      findOneOrAnyRegionStep({
        regionId: input.region_id,
      }),
      findOrCreateCustomerStep({
        customerId: input.customer_id,
        email: input.email,
        hasAccount: false,
      })
    )

    validateSalesChannelStep({ salesChannel })
    const setPricingContext = createHook(
      "setPricingContext",
      {
        region,
        variantIds,
        salesChannel,
        customerData,
        additional_data: input.additional_data,
      },
      {
        resultValidator: pricingContextResult,
      }
    )
    const setPricingContextResult = setPricingContext.getResult()

    const getVariantsAndItemsWithPricesInput = transform(
      {
        input,
        region,
        customerData,
        setPricingContextResult,
        variantIds,
        productVariantsFields,
        requiredVariantFieldsForInventoryConfirmation,
      },
      (data) => {
        return {
          cart: {
            currency_code: data.input.currency_code,
            region: data.region,
            region_id: data.region?.id,
            customer_id: data.customerData.customer?.id,
            customer: data.customerData.customer ?? undefined,
          },
          items: data.input.items,
          setPricingContextResult: data.setPricingContextResult!,
          variants: {
            id: data.variantIds,
            fields: deduplicate([
              ...data.productVariantsFields,
              ...data.requiredVariantFieldsForInventoryConfirmation,
            ]),
          },
        }
      }
    )

    const { variants, lineItems } = getVariantsAndItemsWithPrices.runAsStep({
      input: getVariantsAndItemsWithPricesInput,
    })

    confirmVariantInventoryWorkflow.runAsStep({
      input: {
        sales_channel_id: salesChannel.id,
        variants:
          variants as unknown as ConfirmVariantInventoryWorkflowInputDTO["variants"],
        items: input.items!,
      },
    })

    const cartInput = prepareCartToCreateStep({
      input,
      region,
      customerData,
      salesChannel,
    })

    const itemsToCreate = transform({ lineItems }, (data) => {
      return data.lineItems.map((i) => i.data as CreateLineItemDTO)
    })

    const translatedItems = getTranslatedLineItemsStep({
      items: itemsToCreate,
      variants,
      locale: input.locale,
    })

    const cartToCreate = transform(
      { cartInput, translatedItems } as unknown as {
        cartInput: CreateCartDTO
        translatedItems: CreateLineItemDTO[]
      },
      (data) => {
        data.cartInput.items = data.translatedItems
        return data.cartInput as unknown as CreateCartDTO
      }
    )

    const validate = createHook("validate", {
      input: cartInput,
      cart: cartToCreate,
    })

    const carts = createCartsStep([cartToCreate])
    const cart = transform({ carts }, (data) => data.carts?.[0])

    updateTaxLinesWorkflow.runAsStep({
      input: {
        cart_id: cart.id,
      },
    })

    updateCartPromotionsWorkflow.runAsStep({
      input: {
        cart_id: cart.id,
        promo_codes: input.promo_codes,
        force_refresh_payment_collection: false,
      },
    })

    parallelize(
      refreshPaymentCollectionForCartWorkflow.runAsStep({
        input: {
          cart: cart,
        },
      }),
      emitEventStep({
        eventName: CartWorkflowEvents.CREATED,
        data: { id: cart.id },
      })
    )

    const cartCreated = createHook("cartCreated", {
      cart,
      additional_data: input.additional_data,
    })

    return new WorkflowResponse(cart, {
      hooks: [validate, cartCreated, setPricingContext] as const,
    })
  }
)
