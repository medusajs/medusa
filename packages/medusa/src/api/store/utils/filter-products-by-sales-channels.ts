import {
  AuthenticatedMedusaRequest,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  filterOutInternalProductCategories,
  filterVariantsLocationLevelsBySalesChannel,
} from "../products/helpers"

const PRODUCTS_RELATION = "products"

const collectProductHolders = (
  data: unknown,
  holders: Record<string, any>[]
) => {
  if (Array.isArray(data)) {
    data.forEach((item) => collectProductHolders(item, holders))
    return
  }

  if (!data || typeof data !== "object") {
    return
  }

  for (const [key, value] of Object.entries(data)) {
    if (key === PRODUCTS_RELATION && Array.isArray(value)) {
      holders.push(data)
    }
    collectProductHolders(value, holders)
  }
}

/**
 * Removes the expanded `products` of the given entities, at any depth, that
 * aren't in one of the publishable key's sales channels, the internal and
 * inactive categories of the remaining products, and the location levels of
 * their variants at stock locations outside those channels.
 *
 * `/store/products` filters on sales channels as route middleware, but sales
 * channels are linked to products from another module, so store endpoints that
 * expose `Product` as a relation - product tags, product types, collections,
 * categories - have to prune them after the query. Any new store route that
 * resolves products through another entity has to call this too.
 */
export const filterProductsBySalesChannels = async (
  req: AuthenticatedMedusaRequest<any>,
  data: unknown
) => {
  const holders: Record<string, any>[] = []
  collectProductHolders(data, holders)

  if (!holders.length) {
    return
  }

  const productIds = [
    ...new Set(
      holders.flatMap((holder) =>
        holder[PRODUCTS_RELATION].map((product) => product?.id)
      )
    ),
  ].filter(Boolean)
  const salesChannelIds = req.publishable_key_context?.sales_channel_ids ?? []

  const visibleIds = new Set<string>()
  if (productIds.length && salesChannelIds.length) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data: products } = await query.graph({
      entity: "product",
      fields: ["id"],
      filters: {
        id: productIds,
        sales_channels: { id: salesChannelIds },
      },
    })

    products.forEach((product) => visibleIds.add(product.id))
  }

  for (const holder of holders) {
    holder[PRODUCTS_RELATION] = holder[PRODUCTS_RELATION].filter((product) =>
      visibleIds.has(product?.id)
    )
  }

  filterOutInternalProductCategories(
    holders.flatMap((holder) => holder[PRODUCTS_RELATION])
  )

  await filterVariantsLocationLevelsBySalesChannel(
    req as MedusaStoreRequest<unknown>,
    holders.flatMap((holder) =>
      holder[PRODUCTS_RELATION].flatMap((product) => product?.variants ?? [])
    )
  )
}
