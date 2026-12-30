import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { OrderWorkflowEvents } from "@medusajs/framework/utils"

import { voidOrderGiftCardsWorkflow } from "../workflows/gift-cards/workflows/void-order-gift-cards"

export default async function voidGiftCardsHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await voidOrderGiftCardsWorkflow(container).run({
    input: { order_id: data.id },
  })
}

export const config: SubscriberConfig = {
  event: OrderWorkflowEvents.CANCELED,
}
