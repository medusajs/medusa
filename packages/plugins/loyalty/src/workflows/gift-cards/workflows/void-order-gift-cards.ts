import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"
import { voidAccountsStep } from "../../store-credit/steps/void-accounts"

/**
 * The data to void the gift cards purchased in an order.
 */
export interface VoidOrderGiftCardsWorkflowInput {
  /**
   * The ID of the order that the gift cards were purchased in.
   */
  order_id: string
}

/**
 * This workflow voids the gift cards purchased in an order by debiting their remaining balance.
 * If a gift card was claimed, the claimed amount is debited from the customer's store credit account, up to
 * that account's balance. Amounts that were already spent aren't recovered.
 *
 * This workflow is used when an order is canceled. You can also use it within your own
 * customizations or custom workflows, allowing you to wrap custom logic around voiding gift cards.
 *
 * @example
 * const { result } = await voidOrderGiftCardsWorkflow(container)
 *   .run({
 *     input: {
 *       order_id: "order_123",
 *     },
 *   })
 *
 * @summary
 *
 * Void the gift cards purchased in an order.
 */
export const voidOrderGiftCardsWorkflow = createWorkflow(
  "void-order-gift-cards",
  function (input: VoidOrderGiftCardsWorkflowInput) {
    const orderQuery = useQueryGraphStep({
      entity: "order",
      filters: { id: input.order_id },
      fields: ["id", "items.id"],
      options: { throwIfKeyNotFound: true },
    }).config({ name: "get-order-query" })

    const giftCardFilters = transform({ orderQuery }, ({ orderQuery }) => {
      const order = orderQuery.data[0]

      return {
        reference: "order",
        reference_id: order.id,
        line_item_id: (order.items ?? []).map((item) => item!.id),
      }
    })

    const giftCardsQuery = useQueryGraphStep({
      entity: "gift_card",
      filters: giftCardFilters,
      fields: ["id", "store_credit_account.id"],
    }).config({ name: "get-gift-cards-query" })

    const accountsToVoid = transform(
      { giftCardsQuery, input },
      ({ giftCardsQuery, input }) => {
        return giftCardsQuery.data
          .filter((giftCard) => !!giftCard.store_credit_account)
          .map((giftCard) => ({
            account_id: giftCard.store_credit_account.id,
            reference: "order",
            reference_id: input.order_id,
            note: "Gift card voided: order canceled",
          }))
      }
    )

    const transactions = voidAccountsStep(accountsToVoid)

    return new WorkflowResponse(transactions)
  }
)
