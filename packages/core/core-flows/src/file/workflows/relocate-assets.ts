import type { FileTypes } from "@medusajs/framework/types"
import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { relocateAssetsStep, syncAssetUrlProductCopiesStep } from "../steps"

/**
 * The data to relocate assets.
 *
 * @since 2.25.8
 */
export type RelocateAssetsWorkflowInput = {
  /**
   * The new locations of the assets' files.
   */
  assets: FileTypes.RelocateAssetDTO[]
}

export const relocateAssetsWorkflowId = "relocate-assets"
/**
 * This workflow changes where the files of one or more assets are located. Use it after the files' URLs change,
 * such as when you put a CDN in front of your storage, or after you copy the files to the storage of another
 * [File Module Provider](https://docs.medusajs.com/resources/infrastructure-modules/file).
 *
 * The product images, product thumbnails, and product variant thumbnails that are set to an asset's previous
 * URL are updated too. The thumbnails of cart and order line items don't change.
 *
 * The workflow only updates records. It doesn't move the files, or check that the new URLs work.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * relocate assets within your custom flows.
 *
 * @since 2.25.8
 *
 * @example
 * To replace the prefix of all URLs, for example in a script that you run with `medusa exec`:
 *
 * ```ts
 * const previousPrefix = "https://my-bucket.s3.us-east-1.amazonaws.com/"
 * const newPrefix = "https://cdn.example.com/"
 *
 * const fileModuleService = container.resolve(Modules.FILE)
 * const assets = await fileModuleService.listAssets({
 *   url: { $like: `${previousPrefix}%` }
 * })
 *
 * const { result } = await relocateAssetsWorkflow(container)
 * .run({
 *   input: {
 *     assets: assets.map((asset) => ({
 *       id: asset.id,
 *       url: asset.url.replace(previousPrefix, newPrefix)
 *     }))
 *   }
 * })
 * ```
 *
 * To assign assets to the active provider after you copied their files to its storage with the same keys:
 *
 * ```ts
 * const fileModuleService = container.resolve(Modules.FILE)
 * const providerId = fileModuleService.getActiveProviderId()
 * const assets = await fileModuleService.listAssets({
 *   provider_id: { $ne: providerId }
 * })
 *
 * const { result } = await relocateAssetsWorkflow(container)
 * .run({
 *   input: {
 *     assets: assets.map((asset) => ({
 *       id: asset.id,
 *       file_id: asset.file_id,
 *       provider_id: providerId,
 *       url: `https://new-bucket.s3.us-east-1.amazonaws.com/${asset.file_id}`
 *     }))
 *   }
 * })
 * ```
 *
 * @summary
 *
 * Change the location of assets' files, and the URLs of the product images that use them.
 */
export const relocateAssetsWorkflow = createWorkflow(
  relocateAssetsWorkflowId,
  (
    input: WorkflowData<RelocateAssetsWorkflowInput>
  ): WorkflowResponse<FileTypes.AssetDTO[]> => {
    const { assets, changes } = relocateAssetsStep(input)
    syncAssetUrlProductCopiesStep({ changes })

    return new WorkflowResponse(assets)
  }
)
