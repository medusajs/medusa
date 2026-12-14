import type { AdditionalData } from "@medusajs/framework/types"
import { isDefined, PromotionActions } from "@medusajs/framework/utils"
import {
  createHook,
  createWorkflow,
  transform,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "../../common"
import { acquireLockStep, releaseLockStep } from "../../locking"
import {
  updateCartItemsTranslationsStep,
  updateLineItemsStep,
  validateCartStep,
} from "../steps"
import { cartFieldsForRefreshSteps } from "../utils/fields"
import { pricingContextResult } from "../utils/schemas"
import { getVariantsAndItemsWithPrices } from "./get-variants-and-items-with-prices"
import { refreshPaymentCollectionForCartWorkflow } from "./refresh-payment-collection"
import { updateCartPromotionsWorkflow } from "./update-cart-promotions"
import { updateTaxLinesWorkflow } from "./update-tax-lines"
import { upsertTaxLinesWorkflow } from "./upsert-tax-lines"

/**
 * The details of the cart to refresh.
 */
export type RefreshCartItemsWorkflowInput = {
  /**
   * The cart's ID.
   */
  cart_id: string
  /**
   * The cart reference, if already retrieved. Used to avoid redundant cart
   * fetches when upserting tax lines.
   */
  cart?: any
  /**
   * The promotion codes applied on the cart.
   * These promotion codes will replace previously applied codes.
   */
  promo_codes?: string[]
  /**
   * Force refresh the cart items
   */
  force_refresh?: boolean

  /**
   * The items to refresh.
   */
  items?: any[]

  /**
   * The shipping methods to refresh.
   */
  shipping_methods?: any[]

  /**
   * Whether to force re-calculating tax amounts, which
   * may include sending requests to a third-part tax provider, depending
   * on the configurations of the cart's tax region.
   */
  force_tax_calculation?: boolean

  /**
   * The new locale code to update cart items translations.
   * When provided, all cart items will be re-translated using this locale.
   */
  locale?: string

  /**
   * When true, skips refreshing shipping methods if no line-item promotion
   * adjustments changed (for example, when shipping methods were just priced
   * and added to the cart).
   */
  skip_shipping_methods_refresh?: boolean
}

/**
 * The ID of the {@link refreshCartItemsWorkflow}.
 *
 * @since 2.13.7
 */
export const refreshCartItemsWorkflowId = "refresh-cart-items"
/**
 * This workflow refreshes a cart to ensure its prices, promotion codes, taxes, and other details are applied correctly. It's useful
 * after making a chnge to a cart, such as after adding an item to the cart or adding a promotion code.
 *
 * This workflow is used by other cart-related workflows, such as the {@link addToCartWorkflow} after an item
 * is added to the cart.
 *
 * You can use this workflow within your own customizations or custom workflows, allowing you to refresh the cart after making updates to it in your
 * custom flows.
 *
 * @example
 * const { result } = await refreshCartItemsWorkflow(container)
 * .run({
 *   input: {
 *     cart_id: "cart_123",
 *   }
 * })
 *
 * @summary
 *
 * Refresh a cart's details after an update.
 *
 * @property hooks.setPricingContext - This hook is executed before the cart is refreshed. You can consume this hook to return any custom context useful for the prices retrieval of the variants in the cart.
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
 * import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows";
 * import { StepResponse } from "@medusajs/workflows-sdk";
 *
 * refreshCartItemsWorkflow.hooks.setPricingContext((
 *   { cart, items, additional_data }, { container }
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
 *
 * @property hooks.afterPromotionsApplied - This hook is executed after the cart's prices, tax lines, and promotion adjustments are
 * up to date, and before the cart's payment collection is refreshed. It receives the cart's ID, so you can retrieve the cart with
 * all its line items and the fields your logic needs. You can consume it to apply custom pricing that depends on the whole cart,
 * such as discounts calculated across several line items.
 *
 * Changes made in this hook are not overwritten by the rest of the refresh, and the payment collection is refreshed with the
 * resulting cart total. Tax amounts are calculated from the cart's tax lines when the cart totals are computed, so they reflect
 * the line item prices and adjustments set in this hook.
 *
 * For example:
 *
 * ```ts
 * import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows";
 * import {
 *   ContainerRegistrationKeys,
 *   MedusaError,
 * } from "@medusajs/framework/utils";
 *
 * refreshCartItemsWorkflow.hooks.afterPromotionsApplied(
 *   async ({ cart_id, additional_data }, { container }) => {
 *     const query = container.resolve(ContainerRegistrationKeys.QUERY);
 *     const {
 *       data: [cart],
 *     } = await query.graph({
 *       entity: "cart",
 *       fields: ["id", "customer_id", "items.*", "items.adjustments.*"],
 *       filters: { id: cart_id },
 *     });
 *
 *     if (!cart.customer_id) {
 *       throw new MedusaError(
 *         MedusaError.Types.NOT_ALLOWED,
 *         "No price is available for this cart"
 *       );
 *     }
 *
 *     // Calculate custom pricing for cart.items and persist it,
 *     // for example as line item adjustments.
 *   }
 * );
 * ```
 *
 */
export const refreshCartItemsWorkflow = createWorkflow(
  {
    name: refreshCartItemsWorkflowId,
    idempotent: false,
  },
  (input: WorkflowData<RefreshCartItemsWorkflowInput & AdditionalData>) => {
    acquireLockStep({
      key: input.cart_id,
      timeout: 2,
      ttl: 10,
    })

    const setPricingContext = createHook(
      "setPricingContext",
      {
        cart_id: input.cart_id,
        items: input.items,
        additional_data: input.additional_data,
      },
      {
        resultValidator: pricingContextResult,
      }
    )
    const setPricingContextResult = setPricingContext.getResult()

    when("force-refresh-calculate-prices", { input }, ({ input }) => {
      return !!input.force_refresh
    }).then(() => {
      const { data: cart } = useQueryGraphStep({
        entity: "cart",
        fields: cartFieldsForRefreshSteps,
        filters: { id: input.cart_id },
        pagination: {
          take: 1,
        },
        options: {
          isList: false,
        },
      })

      validateCartStep({ cart })

      const { lineItems } = getVariantsAndItemsWithPrices.runAsStep({
        input: {
          cart,
          setPricingContextResult: setPricingContextResult!,
        },
      })

      updateLineItemsStep({
        id: cart.id,
        items: lineItems,
      })
    })

    when("force-refresh-update-tax-lines", { input }, ({ input }) => {
      return !!input.force_refresh
    }).then(() => {
      updateTaxLinesWorkflow.runAsStep({
        input: { cart_id: input.cart_id },
      })
    })

    when("force-refresh-upsert-tax-lines", { input }, ({ input }) => {
      return (
        !input.force_refresh &&
        (!!input.items?.length || !!input.shipping_methods?.length)
      )
    }).then(() => {
      upsertTaxLinesWorkflow.runAsStep({
        input: transform({ input }, ({ input }) => {
          return {
            cart_id: input.cart_id,
            cart: input.cart,
            items: input.items ?? [],
            shipping_methods: input.shipping_methods ?? [],
            force_tax_calculation: input.force_tax_calculation,
          }
        }),
      })
    })

    const { data: refetchedCart } = useQueryGraphStep({
      entity: "cart",
      fields: cartFieldsForRefreshSteps,
      filters: { id: input.cart_id },
      options: { isList: false },
    }).config({ name: "refetch-cart" })

    const { cartPromoCodes, skipShippingMethodsRefresh } = transform(
      { refetchedCart, input },
      ({ refetchedCart, input }) => {
        const promoCodes = isDefined(input.promo_codes)
          ? input.promo_codes
          : refetchedCart.promotions.map((p) => p?.code).filter(Boolean)

        const skipShippingMethodsRefresh =
          !!input.skip_shipping_methods_refresh &&
          !input.force_refresh &&
          !input.items?.length &&
          !isDefined(input.promo_codes)

        return {
          cartPromoCodes: promoCodes,
          skipShippingMethodsRefresh,
        }
      }
    )

    updateCartPromotionsWorkflow.runAsStep({
      input: {
        cart_id: input.cart_id,
        cart: refetchedCart,
        promo_codes: cartPromoCodes,
        action: PromotionActions.REPLACE,
        force_refresh_payment_collection: false,
        skip_shipping_methods_refresh: skipShippingMethodsRefresh,
        additional_data: input.additional_data,
      },
    })

    when("should-update-item-translations", { input }, ({ input }) => {
      return !!input.locale
    }).then(() => {
      updateCartItemsTranslationsStep({
        cart_id: input.cart_id,
        locale: input.locale!,
        items: refetchedCart.items,
      })
    })

    const afterPromotionsApplied = createHook("afterPromotionsApplied", {
      cart_id: input.cart_id,
      additional_data: input.additional_data,
    })

    const beforeRefreshingPaymentCollection = createHook(
      "beforeRefreshingPaymentCollection",
      { input }
    )

    refreshPaymentCollectionForCartWorkflow.runAsStep({
      input: { cart: refetchedCart },
    })

    releaseLockStep({
      key: input.cart_id,
    })

    return new WorkflowResponse(refetchedCart, {
      hooks: [
        setPricingContext,
        afterPromotionsApplied,
        beforeRefreshingPaymentCollection,
      ] as const,
    })
  }
)
