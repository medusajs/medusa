import type { FileTypes, IFileModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { AssetUrlChange } from "./sync-asset-url-product-copies"

/**
 * The data to relocate assets.
 *
 * @since 2.25.8
 */
export type RelocateAssetsStepInput = {
  /**
   * The new locations of the assets' files.
   */
  assets: FileTypes.RelocateAssetDTO[]
}

/**
 * The relocated assets.
 *
 * @since 2.25.8
 */
export type RelocateAssetsStepOutput = {
  /**
   * The updated assets.
   */
  assets: FileTypes.AssetDTO[]
  /**
   * The changes in the assets' URLs.
   */
  changes: AssetUrlChange[]
}

export const relocateAssetsStepId = "relocate-assets"
/**
 * This step changes the URL of one or more assets and, optionally, the provider and key of their
 * files. It doesn't move the files.
 *
 * Records that hold a copy of an asset's URL aren't updated. Pass the returned `changes`
 * to `syncAssetUrlProductCopiesStep` after it to update the products.
 *
 * @since 2.25.8
 *
 * @example
 * const { assets, changes } = relocateAssetsStep({
 *   assets: [
 *     {
 *       id: "asset_123",
 *       url: "https://cdn.example.com/shirt.png"
 *     }
 *   ]
 * })
 */
export const relocateAssetsStep = createStep(
  relocateAssetsStepId,
  async (data: RelocateAssetsStepInput, { container }) => {
    if (!data.assets.length) {
      return new StepResponse<RelocateAssetsStepOutput, FileTypes.AssetDTO[]>(
        { assets: [], changes: [] },
        []
      )
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const previousAssets = await service.listAssets(
      { id: data.assets.map((asset) => asset.id) },
      { select: ["id", "url", "file_id", "provider_id"], take: null }
    )
    const assets = await service.relocateAssets(data.assets)

    const newUrls = new Map(assets.map((asset) => [asset.id, asset.url]))
    const changes = previousAssets
      .map(({ id, url }) => ({ previous_url: url, url: newUrls.get(id)! }))
      .filter((change) => change.url !== change.previous_url)

    return new StepResponse({ assets, changes }, previousAssets)
  },
  async (previousAssets, { container }) => {
    if (!previousAssets?.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    await service.relocateAssets(previousAssets)
  }
)
