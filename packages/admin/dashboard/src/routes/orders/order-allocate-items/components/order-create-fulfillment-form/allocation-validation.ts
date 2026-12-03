import { AdminOrderLineItem } from "@medusajs/types"
import { ExtendedVariant } from "../../../../product-variants/product-variant-detail/constants"

export type AllocationLineItem = AdminOrderLineItem & {
  variant?: ExtendedVariant
}

type GetOverAllocatedKeysInput = {
  items: AllocationLineItem[]
  quantities: Record<string, string | number | undefined>
  locationId?: string
}

/**
 * Returns `${lineItemId}-${inventoryItemId}` keys whose entered quantity
 * exceeds `available_quantity` at `locationId`.
 *
 * Missing location levels are treated as 0 available so any positive quantity
 * is flagged as over-allocated rather than being rejected only by the backend.
 */
export function getOverAllocatedKeys({
  items,
  quantities,
  locationId,
}: GetOverAllocatedKeysInput): string[] {
  if (!locationId) {
    return []
  }

  const overAllocated: string[] = []

  for (const item of items) {
    for (const inventory of item.variant?.inventory ?? []) {
      if (!inventory.id) {
        continue
      }

      const key = `${item.id}-${inventory.id}`
      const rawQuantity = quantities[key]

      if (
        rawQuantity === undefined ||
        rawQuantity === null ||
        rawQuantity === ""
      ) {
        continue
      }

      const quantity = Number(rawQuantity)

      if (Number.isNaN(quantity)) {
        continue
      }

      const level = inventory.location_levels?.find(
        (l) => l.location_id === locationId
      )
      const availableQuantity = level?.available_quantity ?? 0

      if (quantity > availableQuantity) {
        overAllocated.push(key)
      }
    }
  }

  return overAllocated
}
