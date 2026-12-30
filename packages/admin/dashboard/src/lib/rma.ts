import { AdminOrderLineItem, HttpTypes } from "@medusajs/types"

/**
 * For estimated difference show pending difference and subtract the total of inbound items (assume all items will be returned correctly)
 * We don't include inbound total in the pending difference because it will be considered returned when the receive flow is completed
 */
export function getEstimatedDifference(
  preview: HttpTypes.AdminOrderPreview,
  inboundItems: HttpTypes.AdminOrderLinePreview[]
): number {
  return (
    preview.summary.pending_difference -
    inboundItems.reduce((acc, item) => acc + item.return_requested_total, 0)
  )
}

export function getReturnableQuantity(item: AdminOrderLineItem): number {
  const {
    delivered_quantity,
    return_received_quantity,
    return_dismissed_quantity,
    return_requested_quantity,
  } = item.detail

  return (
    delivered_quantity -
    (return_received_quantity +
      return_requested_quantity +
      return_dismissed_quantity)
  )
}
