import { refetchEntities } from "@medusajs/framework/http"
import { MedusaContainer } from "@medusajs/framework/types"
import { deduplicate, Modules } from "@medusajs/framework/utils"

export const getActiveProviderId = (scope: MedusaContainer): string =>
  scope.resolve(Modules.FILE).getActiveProviderId()

/**
 * Retrieves assets by ID or filters, each with how many records of each data model use it.
 */
export const refetchAssets = async ({
  fields = [],
  ...config
}: Omit<Parameters<typeof refetchEntities>[0], "entity">) => {
  const { data, metadata } = await refetchEntities({
    ...config,
    entity: "asset",
    // The ID is needed to match the assets with their counts.
    fields: deduplicate([...fields, "id"]),
  })

  const counts = await config.scope
    .resolve(Modules.FILE)
    .listAssetReferenceCounts({ asset_id: data.map((asset) => asset.id) })

  const countsByAssetId = new Map<string, Record<string, number>>()
  for (const { asset_id, reference, count } of counts) {
    countsByAssetId.set(asset_id, {
      ...countsByAssetId.get(asset_id),
      [reference]: count,
    })
  }

  return {
    assets: data.map((asset) => ({
      ...asset,
      reference_counts: countsByAssetId.get(asset.id) ?? {},
    })),
    metadata,
  }
}
