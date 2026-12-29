import type { FileTypes, IFileModuleService } from "@medusajs/framework/types"
import { isDefined, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The data to relocate assets.
 *
 * @since 2.26.0
 */
export type RelocateAssetsStepInput = {
  /**
   * The new locations of the assets' files.
   */
  assets: FileTypes.RelocateAssetDTO[]
}

export const relocateAssetsStepId = "relocate-assets"
/**
 * This step changes the URL of one or more assets and, optionally, the provider and key of their
 * files. It doesn't move the files.
 *
 * Records that hold a copy of an asset's URL aren't updated. Use `syncAssetUrlCopiesStep` after it.
 *
 * @since 2.26.0
 *
 * @example
 * const data = relocateAssetsStep({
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
      return new StepResponse<
        FileTypes.AssetDTO[],
        FileTypes.RelocateAssetDTO[]
      >([], [])
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const previousAssets = await service.listAssets(
      { id: data.assets.map((asset) => asset.id) },
      { select: ["id", "url", "file_id", "provider_id"], take: null }
    )

    const assets = await service.relocateAssets(data.assets)

    const movedIds = new Set(
      data.assets
        .filter((asset) => isDefined(asset.provider_id))
        .map((asset) => asset.id)
    )
    const toRestore = previousAssets.map(
      ({ id, url, file_id, provider_id }): FileTypes.RelocateAssetDTO =>
        movedIds.has(id) ? { id, url, file_id, provider_id } : { id, url }
    )

    return new StepResponse(assets, toRestore)
  },
  async (toRestore, { container }) => {
    if (!toRestore?.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    await service.relocateAssets(toRestore)
  }
)
