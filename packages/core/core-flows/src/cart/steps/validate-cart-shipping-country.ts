import type { CartWorkflowDTO } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The input for the validate cart shipping country step.
 *
 * @since 2.24.4
 */
export interface ValidateCartShippingCountryStepInput {
  /**
   * The cart to validate.
   */
  cart: CartWorkflowDTO
}

/**
 * The ID of the validate cart shipping country step.
 *
 * @since 2.24.4
 */
export const validateCartShippingCountryStepId =
  "validate-cart-shipping-country"
/**
 * This step validates that the country of a cart's shipping address is one of the
 * countries of the cart's region before completing the cart and placing an order.
 * If the region has countries and the shipping address has a country that isn't one of them,
 * the step throws an error.
 *
 * @example
 * validateCartShippingCountryStep({
 *   cart
 * })
 *
 * @since 2.24.4
 */
export const validateCartShippingCountryStep = createStep(
  validateCartShippingCountryStepId,
  async (data: ValidateCartShippingCountryStepInput) => {
    const countryCode = data.cart.shipping_address?.country_code?.toLowerCase()

    if (!countryCode || !data.cart.region?.countries?.length) {
      return new StepResponse(void 0)
    }

    const isInRegion = data.cart.region.countries.some(
      (country) => country.iso_2?.toLowerCase() === countryCode
    )

    if (!isInRegion) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Country with code ${data.cart.shipping_address!.country_code} is not within region ${data.cart.region.name}`
      )
    }

    return new StepResponse(void 0)
  }
)
