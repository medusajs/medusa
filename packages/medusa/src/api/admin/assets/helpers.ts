import { refetchEntity } from "@medusajs/framework/http"
import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

export const getActiveProviderId = (scope: MedusaContainer): string =>
  scope.resolve(Modules.FILE).getActiveProviderId()

/**
 * Adds to each asset how many records of each data model use it.
 */
export const withReferenceCounts = async <T extends { id: string }>(
  assets: T[],
  scope: MedusaContainer
): Promise<(T & { reference_counts: Record<string, number> })[]> => {
  const counts = await scope
    .resolve(Modules.FILE)
    .listAssetReferenceCounts({ asset_id: assets.map((asset) => asset.id) })

  const countsByAssetId = new Map<string, Record<string, number>>()
  for (const { asset_id, reference, count } of counts) {
    countsByAssetId.set(asset_id, {
      ...countsByAssetId.get(asset_id),
      [reference]: count,
    })
  }

  return assets.map((asset) => ({
    ...asset,
    reference_counts: countsByAssetId.get(asset.id) ?? {},
  }))
}

/**
 * The ID is needed to match the assets with other data, so it's always retrieved.
 */
export const withIdField = (fields: string[]): string[] => [
  ...new Set([...fields, "id"]),
]

/**
 * Retrieves an asset, or throws if it doesn't exist.
 */
export const refetchAsset = async (
  id: string,
  scope: MedusaContainer,
  fields: string[]
) => {
  const asset = await refetchEntity({
    entity: "asset",
    idOrFilter: id,
    scope,
    fields,
  })

  if (!asset) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Asset with id: ${id} was not found`
    )
  }

  return asset
}
