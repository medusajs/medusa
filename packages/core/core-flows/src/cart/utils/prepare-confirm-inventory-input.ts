import {
  BigNumberInput,
  ConfirmVariantInventoryWorkflowInputDTO,
} from "@medusajs/framework/types"
import {
  BigNumber,
  MathBN,
  MedusaError,
  deepFlatMap,
} from "@medusajs/framework/utils"

/**
 * The order fields required to confirm inventory availability.
 * Use these fields when querying an order to pass to
 * `prepareConfirmInventoryInput`.
 */
export const requiredOrderFieldsForInventoryConfirmation = [
  "id",
  "version",
  "canceled_at",
  "sales_channel_id",
  "items.*",
  "items.variant.manage_inventory",
  "items.variant.allow_backorder",
  "items.variant.inventory_items.inventory_item_id",
  "items.variant.inventory_items.required_quantity",
  "items.variant.inventory_items.inventory.location_levels.stocked_quantity",
  "items.variant.inventory_items.inventory.location_levels.reserved_quantity",
  "items.variant.inventory_items.inventory.location_levels.raw_stocked_quantity",
  "items.variant.inventory_items.inventory.location_levels.raw_reserved_quantity",
  "items.variant.inventory_items.inventory.location_levels.location_id",
  "items.variant.inventory_items.inventory.location_levels.stock_locations.id",
  "items.variant.inventory_items.inventory.location_levels.stock_locations.name",
  "items.variant.inventory_items.inventory.location_levels.stock_locations.sales_channels.id",
  "items.variant.inventory_items.inventory.location_levels.stock_locations.sales_channels.name",
]

/**
 * The variant fields required to confirm inventory availability.
 * Use these fields when querying a variant to pass to
 * `prepareConfirmInventoryInput`.
 */
export const requiredVariantFieldsForInventoryConfirmation = [
  "manage_inventory",
  "allow_backorder",
  "inventory_items.inventory_item_id",
  "inventory_items.required_quantity",
  "inventory_items.inventory.location_levels.stocked_quantity",
  "inventory_items.inventory.location_levels.reserved_quantity",
  "inventory_items.inventory.location_levels.raw_stocked_quantity",
  "inventory_items.inventory.location_levels.raw_reserved_quantity",
  "inventory_items.inventory.location_levels.location_id",
  "inventory_items.inventory.location_levels.stock_locations.id",
  "inventory_items.inventory.location_levels.stock_locations.name",
  "inventory_items.inventory.location_levels.stock_locations.sales_channels.id",
  "inventory_items.inventory.location_levels.stock_locations.sales_channels.name",
]

interface PreferredLocationsInput {
  cart: {
    shipping_methods?: { shipping_option_id?: string | null }[] | null
    items?:
      | {
          requires_shipping?: boolean | null
          variant_id?: string | null
          variant?: {
            product?: {
              shipping_profile?: { id: string } | null
            } | null
          } | null
        }[]
      | null
  }
  shippingOptions?:
    | {
        id: string
        shipping_profile_id?: string | null
        service_zone?: {
          fulfillment_set?: { location?: { id: string } | null } | null
        } | null
      }[]
    | null
}

/**
 * Match the locations of the cart's selected shipping options to each
 * variant's shipping profile. Items that don't require shipping keep the
 * default sales-channel location order.
 */
export const getPreferredLocationIdsByVariant = ({
  cart,
  shippingOptions,
}: PreferredLocationsInput): Record<string, string[]> => {
  const optionsById = new Map(
    (shippingOptions ?? []).map((option) => [option.id, option] as const)
  )
  const locationsByProfile = new Map<string, string[]>()

  for (const method of cart.shipping_methods ?? []) {
    const option = method.shipping_option_id
      ? optionsById.get(method.shipping_option_id)
      : undefined
    const profileId = option?.shipping_profile_id
    const locationId = option?.service_zone?.fulfillment_set?.location?.id

    if (!profileId || !locationId) {
      continue
    }

    const locations = locationsByProfile.get(profileId) ?? []
    if (!locations.includes(locationId)) {
      locations.push(locationId)
    }
    locationsByProfile.set(profileId, locations)
  }

  const preferredLocations: Record<string, string[]> = {}
  for (const item of cart.items ?? []) {
    const profileId = item.variant?.product?.shipping_profile?.id
    if (!item.requires_shipping || !item.variant_id || !profileId) {
      continue
    }

    const locations = locationsByProfile.get(profileId)
    if (locations?.length) {
      preferredLocations[item.variant_id] = locations
    }
  }

  return preferredLocations
}

interface ConfirmInventoryPreparationInput {
  product_variant_inventory_items: {
    variant_id: string
    inventory_item_id: string
    required_quantity: number
  }[]
  items: {
    id?: string
    variant_id?: string | null
    quantity: BigNumberInput
    allow_backorder?: boolean
  }[]
  variants: {
    id: string
    manage_inventory?: boolean
    allow_backorder?: boolean
  }[]
  location_ids: string[]
  preferred_location_ids_by_variant?: Record<string, string[]>
  stockAvailability: Map<string, Map<string, BigNumberInput>>
}

interface ConfirmInventoryItem {
  id?: string
  inventory_item_id: string
  required_quantity: number
  allow_backorder: boolean
  quantity: BigNumberInput
  location_ids: string[]
}

/**
 * This function prepares the input for the confirm inventory workflow.
 * In essesnce, it maps a list of cart items to a list of inventory items,
 * serving as a bridge between the cart and inventory domains.
 *
 * @throws {MedusaError} INVALID_DATA if any cart item is for a variant that has no inventory items.
 * @throws {MedusaError} INVALID_DATA if any cart item is for a variant with no stock locations in the input.sales_channel_id. An exception is made for variants with allow_backorder set to true.
 *
 * @returns {ConfirmInventoryPreparationInput}
 * A list of inventory items to confirm. Only inventory items for variants with managed inventory are included.
 */
export const prepareConfirmInventoryInput = (data: {
  input: ConfirmVariantInventoryWorkflowInputDTO & {
    /**
     * The stock locations to prefer when reserving inventory for each variant,
     * e.g. the locations matching its shipping profile. Other sales-channel
     * locations remain available as fallbacks.
     */
    preferred_location_ids_by_variant?: Record<string, string[]>
  }
}) => {
  const productVariantInventoryItems = new Map<string, any>()
  const stockLocationIds = new Set<string>()
  const allVariants = new Map<string, any>()
  const mapLocationAvailability = new Map<string, Map<string, BigNumberInput>>()
  const variantsWithLocationForChannel = new Set<string>()
  const variantsWithInventoryItems = new Set<string>()
  let hasManagedInventory = false

  const salesChannelId = data.input.sales_channel_id

  // Variants for which an item explicitly opts into backorder, overriding the
  // variant's own `allow_backorder` setting (e.g. an admin adding an
  // out-of-stock item to a draft order).
  const itemBackorderVariantIds = new Set(
    (data.input.items ?? [])
      .filter((item) => item.allow_backorder && item.variant_id)
      .map((item) => item.variant_id as string)
  )

  for (const updateItem of data.input.itemsToUpdate ?? []) {
    const updateItem_ = "data" in updateItem ? updateItem.data : updateItem

    const item = data.input.items.find(
      (item) => item.variant_id === updateItem_.variant_id
    )
    if (item && updateItem_.quantity) {
      item.quantity = updateItem_.quantity!
    }
  }

  deepFlatMap(
    data.input,
    "variants.inventory_items.inventory.location_levels.stock_locations.sales_channels",
    ({
      variants,
      inventory_items,
      location_levels,
      stock_locations,
      sales_channels,
    }) => {
      if (!variants) {
        return
      }

      if (salesChannelId && sales_channels?.id === salesChannelId) {
        variantsWithLocationForChannel.add(variants.id)
      }

      if (location_levels && inventory_items) {
        const availability = MathBN.sub(
          location_levels.raw_stocked_quantity ??
            location_levels.stocked_quantity ??
            0,
          location_levels.raw_reserved_quantity ??
            location_levels.reserved_quantity ??
            0
        )

        if (!mapLocationAvailability.has(location_levels.location_id)) {
          mapLocationAvailability.set(location_levels.location_id, new Map())
        }

        const locationMap = mapLocationAvailability.get(
          location_levels.location_id
        )!
        locationMap.set(
          inventory_items.inventory_item_id,
          new BigNumber(availability)
        )
      }

      if (stock_locations && sales_channels?.id === salesChannelId) {
        stockLocationIds.add(stock_locations.id)
      }

      if (inventory_items) {
        variantsWithInventoryItems.add(variants.id)

        const inventoryItemId = inventory_items.inventory_item_id
        const mapKey = `${inventoryItemId}-${inventory_items.variant_id}`

        if (!productVariantInventoryItems.has(mapKey)) {
          productVariantInventoryItems.set(mapKey, {
            variant_id: inventory_items.variant_id,
            inventory_item_id: inventoryItemId,
            required_quantity: inventory_items.required_quantity,
          })
        }
      }

      if (!allVariants.has(variants.id)) {
        if (!hasManagedInventory && variants.manage_inventory) {
          hasManagedInventory = true
        }

        allVariants.set(variants.id, {
          id: variants.id,
          manage_inventory: variants.manage_inventory,
          allow_backorder: variants.allow_backorder,
        })
      }
    }
  )

  if (!hasManagedInventory) {
    return { items: [] }
  }

  if (salesChannelId) {
    for (const variant of allVariants.values()) {
      if (
        variant.manage_inventory &&
        !variantsWithLocationForChannel.has(variant.id) &&
        !variant.allow_backorder &&
        !itemBackorderVariantIds.has(variant.id)
      ) {
        if (!variantsWithInventoryItems.has(variant.id)) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `Variant ${variant.id} does not have any inventory items associated with it.`
          )
        }

        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Sales channel ${salesChannelId} is not associated with any stock location for variant ${variant.id}.`
        )
      }
    }
  }

  const items = formatInventoryInput({
    product_variant_inventory_items: Array.from(
      productVariantInventoryItems.values()
    ),
    location_ids: Array.from(stockLocationIds),
    preferred_location_ids_by_variant:
      data.input.preferred_location_ids_by_variant,
    stockAvailability: mapLocationAvailability,
    items: data.input.items,
    variants: Array.from(allVariants.values()),
  })

  return { items }
}

const formatInventoryInput = ({
  product_variant_inventory_items,
  location_ids,
  preferred_location_ids_by_variant,
  items,
  stockAvailability,
  variants,
}: ConfirmInventoryPreparationInput) => {
  if (!product_variant_inventory_items.length) {
    return []
  }

  const variantsMap = new Map<
    string,
    ConfirmInventoryPreparationInput["variants"][0]
  >(variants.map((v) => [v.id, v]))

  const itemsToConfirm: ConfirmInventoryItem[] = []

  items.forEach((item) => {
    const variant = variantsMap.get(item.variant_id!)

    if (!variant?.manage_inventory) {
      return
    }

    const variantInventoryItems = product_variant_inventory_items.filter(
      (i) => i.variant_id === item.variant_id
    )

    if (!variantInventoryItems.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Variant ${item.variant_id} does not have any inventory items associated with it.`
      )
    }

    const preferredLocationIds = Array.from(
      new Set(preferred_location_ids_by_variant?.[variant.id] ?? [])
    ).filter((id) => location_ids.includes(id))
    const orderedLocationIds = [
      ...preferredLocationIds,
      ...location_ids.filter((id) => !preferredLocationIds.includes(id)),
    ]

    variantInventoryItems.forEach((variantInventoryItem) => {
      const locationsWithAvailability = orderedLocationIds.filter((locId) =>
        MathBN.gte(
          stockAvailability
            .get(locId)
            ?.get(variantInventoryItem.inventory_item_id) ?? 0,
          MathBN.mult(variantInventoryItem.required_quantity, item.quantity)
        )
      )

      const locationsWithLevel = orderedLocationIds.filter((locId) =>
        stockAvailability
          .get(locId)
          ?.has(variantInventoryItem.inventory_item_id)
      )

      itemsToConfirm.push({
        id: item.id,
        inventory_item_id: variantInventoryItem.inventory_item_id,
        required_quantity: variantInventoryItem.required_quantity,
        allow_backorder: !!variant.allow_backorder || !!item.allow_backorder,
        quantity: item.quantity,
        location_ids: locationsWithAvailability.length
          ? locationsWithAvailability
          : locationsWithLevel.length
            ? locationsWithLevel
            : orderedLocationIds,
      })
    })
  })

  return itemsToConfirm
}
