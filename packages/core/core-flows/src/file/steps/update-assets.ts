import type { FileTypes, IFileModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The data to update assets.
 */
export type UpdateAssetsStepInput = {
  /**
   * The assets to update.
   */
  assets: FileTypes.UpdateAssetDTO[]
}

export const updateAssetsStepId = "update-assets"
/**
 * This step updates the filename, alternative text, or metadata of one or more assets. It
 * doesn't change the stored files.
 *
 * @since 2.26.0
 *
 * @example
 * const data = updateAssetsStep({
 *   assets: [
 *     {
 *       id: "asset_123",
 *       alt_text: "A red shirt"
 *     }
 *   ]
 * })
 */
export const updateAssetsStep = createStep(
  updateAssetsStepId,
  async (data: UpdateAssetsStepInput, { container }) => {
    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const previousAssets = await service.listAssets(
      { id: data.assets.map((asset) => asset.id) },
      { select: ["id", "filename", "alt_text", "metadata"] }
    )

    const assets = await service.updateAssets(data.assets)

    const updates = new Map(data.assets.map((asset) => [asset.id, asset]))
    const toRestore = previousAssets.map(
      ({ id, filename, alt_text, metadata }) => ({
        id,
        filename,
        alt_text,
        // Metadata is merged on update, and an empty string removes a key. So, the keys
        // that the update adds must be explicitly removed.
        metadata: metadata && {
          ...Object.fromEntries(
            Object.keys(updates.get(id)?.metadata ?? {}).map((key) => [key, ""])
          ),
          ...metadata,
        },
      })
    )

    return new StepResponse(assets, toRestore)
  },
  async (toRestore, { container }) => {
    if (!toRestore?.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    await service.updateAssets(toRestore)
  }
)
