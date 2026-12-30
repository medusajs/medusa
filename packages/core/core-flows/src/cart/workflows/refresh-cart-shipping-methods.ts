import { deduplicate, isDefined, isPresent, MathBN } from "@medusajs/framework/utils"
import {
  createHook,
  createWorkflow,
  parallelize,
  transform,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { AdditionalData } from "@medusajs/types"
import { useQueryGraphStep } from "../../common"
import { acquireLockStep, releaseLockStep } from "../../locking"
import { removeShippingMethodFromCartStep, validateCartStep } from "../steps"
import { updateShippingMethodsStep } from "../steps/update-shipping-methods"
import {
  cartFieldsForCalculateShippingOptionsPrices,
  cartFieldsForPricingContext,
} from "../utils/fields"
import { listShippingOptionsForCartWithPricingWorkflow } from "./list-shipping-options-for-cart-with-pricing"

const cartFields = deduplicate([
  ...cartFieldsForCalculateShippingOptionsPrices,
  ...cartFieldsForPricingContext,
  "completed_at",
  "shipping_methods.*",
  "shipping_methods.shipping_option_id",
  "shipping_methods.data",
  "items.requires_shipping",
])

/**
 * The details of the cart to refresh.
 */
export type RefreshCartShippingMethodsWorkflowInput = {
  /**
   * The cart's ID.
   */
  cart_id?: string
  /**
   * The Cart reference.
   */
  cart?: any
}

export const refreshCartShippingMethodsWorkflowId =
  "refresh-cart-shipping-methods"
/**
 * This workflow refreshes a cart's shipping methods, ensuring that their associated shipping options can still be used on the cart,
 * and retrieve their correct pricing after a cart update. This workflow is used by the {@link updateCartPromotionsWorkflow}.
 *
 * You can use this workflow within your own customizations or custom workflows, allowing you to refresh the cart's shipping method after making updates to the cart.
 *
 * @example
 * const { result } = await refreshCartShippingMethodsWorkflow(container)
 * .run({
 *   input: {
 *     cart_id: "cart_123",
 *   }
 * })
 *
 * @summary
 *
 * Refresh a cart's shipping methods after an update.
 *
 * @property hooks.validate - This hook is executed before all operations. You can consume this hook to perform any custom validation. If validation fails, you can throw an error to stop the workflow execution.
 */
export const refreshCartShippingMethodsWorkflow = createWorkflow(
  {
    name: refreshCartShippingMethodsWorkflowId,
    idempotent: false,
  },
  (
    input: WorkflowData<
      RefreshCartShippingMethodsWorkflowInput & AdditionalData
    >
  ) => {
    const shouldExecute = transform({ input }, ({ input }) => {
      if (input.cart) {
        return !!input.cart.shipping_methods?.length
      }

      return !!input.cart_id
    })

    const cartId = transform({ input }, ({ input }) => {
      return input.cart_id ?? input.cart?.id
    })

    const fetchCart = when(
      "fetch-cart",
      { shouldExecute },
      ({ shouldExecute }) => {
        return shouldExecute
      }
    ).then(() => {
      const { data: cart } = useQueryGraphStep({
        entity: "cart",
        fields: cartFields,
        filters: { id: cartId },
        options: {
          throwIfKeyNotFound: true,
          isList: false,
        },
      }).config({ name: "get-cart" })

      return cart
    })

    const cart = transform({ fetchCart, input }, ({ fetchCart, input }) => {
      return fetchCart ?? input.cart
    })

    validateCartStep({ cart })

    acquireLockStep({
      key: cart.id,
      timeout: 2,
      ttl: 10,
    })

    const listShippingOptionsInput = transform({ cart }, ({ cart }) =>
      (cart.shipping_methods || [])
        .map((shippingMethod) => ({
          id: shippingMethod.shipping_option_id,
          data: shippingMethod.data,
        }))
        .filter(Boolean)
    )

    const validate = createHook("validate", {
      input,
      cart,
    })

    const hasChanges = when(
      "should-prepare-shipping-methods",
      { listShippingOptionsInput },
      ({ listShippingOptionsInput }) => {
        return !!listShippingOptionsInput?.length
      }
    ).then(() => {
      const shippingOptions =
        listShippingOptionsForCartWithPricingWorkflow.runAsStep({
          input: {
            options: listShippingOptionsInput,
            cart_id: cart.id,
            cart,
            is_return: false,
            additional_data: input.additional_data,
          },
        })

      // Creates an object on which shipping methods to remove or update depending
      // on the validity of the shipping options for the cart
      const shippingMethodsData = transform(
        { cart, shippingOptions },
        ({ cart, shippingOptions }) => {
          const { shipping_methods: shippingMethods = [], items = [] } = cart

          // Collect profile IDs still required by remaining cart items so that
          // shipping methods for profiles with no matching items can be dropped.
          // Avoid clearing shipping methods for single-method carts.
          const shouldCleanupOrphanProfiles = shippingMethods.length > 1
          const requiredProfileIds = new Set(
            (items as any[])
              .filter((item) => item.requires_shipping)
              .map((item) => item.variant?.product?.shipping_profile?.id)
              .filter(Boolean)
          )

          const validShippingMethods = shippingMethods.filter(
            (shippingMethod) => {
              // Fetch  the available shipping options for the cart context and find the one associated
              // with the current shipping method
              const shippingOption = shippingOptions.find(
                (shippingOption) =>
                  shippingOption.id === shippingMethod.shipping_option_id
              )

              const shippingOptionPrice =
                shippingOption?.calculated_price?.calculated_amount

              // The shipping method is only valid if both the shipping option and the price is found
              // for the context of the cart. The invalid options will lead to a deleted shipping method
              if (
                !isPresent(shippingOption) ||
                !isDefined(shippingOptionPrice)
              ) {
                return false
              }

              // Remove shipping methods whose profile is no longer required by any remaining item.
              const profileId = shippingOption.shipping_profile_id
              if (
                shouldCleanupOrphanProfiles &&
                profileId &&
                !requiredProfileIds.has(profileId)
              ) {
                return false
              }

              return true
            }
          )

          const shippingMethodIds = shippingMethods.map((sm) => sm.id)
          const validShippingMethodIds = validShippingMethods.map((sm) => sm.id)
          const invalidShippingMethodIds = shippingMethodIds.filter(
            (id) => !validShippingMethodIds.includes(id)
          )

          const shippingMethodsToUpdate = validShippingMethods
            .map((shippingMethod) => {
              const shippingOption = shippingOptions.find(
                (s) => s.id === shippingMethod.shipping_option_id
              )!

              const nextAmount =
                shippingOption.calculated_price.calculated_amount
              const nextIsTaxInclusive =
                !!shippingOption.calculated_price
                  .is_calculated_price_tax_inclusive

              const hasChanged =
                shippingMethod.name !== shippingOption.name ||
                !MathBN.eq(shippingMethod.amount, nextAmount) ||
                !!shippingMethod.is_tax_inclusive !== nextIsTaxInclusive

              if (!hasChanged) {
                return null
              }

              return {
                id: shippingMethod.id,
                shipping_option_id: shippingOption.id,
                name: shippingOption.name,
                amount: nextAmount,
                is_tax_inclusive: nextIsTaxInclusive,
              }
            })
            .filter(
              (update): update is NonNullable<typeof update> => update !== null
            )

          const hasAmountChanges = shippingMethodsToUpdate.some((update) => {
            const shippingMethod = shippingMethods.find(
              (sm) => sm.id === update.id
            )

            return (
              !MathBN.eq(shippingMethod.amount, update.amount) ||
              !!shippingMethod.is_tax_inclusive !== !!update.is_tax_inclusive
            )
          })

          return {
            shippingMethodsToRemove: invalidShippingMethodIds,
            shippingMethodsToUpdate,
            hasChanges: invalidShippingMethodIds.length > 0 || hasAmountChanges,
          }
        }
      )

      parallelize(
        removeShippingMethodFromCartStep({
          shipping_method_ids: shippingMethodsData.shippingMethodsToRemove,
        }),
        updateShippingMethodsStep(shippingMethodsData.shippingMethodsToUpdate)
      )

      releaseLockStep({
        key: cart.id,
      })

      return shippingMethodsData.hasChanges
    })

    const result = transform({ hasChanges }, ({ hasChanges }) => ({
      has_changes: !!hasChanges,
    }))

    return new WorkflowResponse(result, {
      hooks: [validate],
    })
  }
)
