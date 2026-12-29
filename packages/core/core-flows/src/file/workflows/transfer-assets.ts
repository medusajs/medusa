import type { FileTypes } from "@medusajs/framework/types"
import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { syncAssetUrlCopiesStep, transferAssetsStep } from "../steps"

/**
 * The data to transfer assets to the active File Module Provider.
 *
 * @since 2.26.0
 */
export type TransferAssetsWorkflowInput = {
  /**
   * The IDs of the assets to transfer.
   */
  ids: string[]
}

export const transferAssetsWorkflowId = "transfer-assets"
/**
 * This workflow copies the files of one or more assets to the active
 * [File Module Provider](https://docs.medusajs.com/resources/infrastructure-modules/file), and updates the
 * assets to use the new files. Use it after you switch to another provider or bucket. If only the files' URLs
 * changed, use the `rewriteAssetUrlsWorkflow` instead.
 *
 * The product images that use the assets are updated too, and so are the thumbnails of their products and
 * variants if they're set to the previous URL. The thumbnails of cart and order line items don't change.
 *
 * Assets that the active provider already stores are skipped, and aren't returned. An asset is considered stored
 * by another provider if its `provider_id` isn't the active provider's registered ID, so to transfer assets between
 * two buckets of the same provider, set a different `id` for the provider in `medusa-config.ts`.
 *
 * The files are downloaded from the assets' URLs, which must still be accessible. The workflow throws an error, and
 * transfers nothing, if a file can't be downloaded or an asset is private.
 *
 * The files are transferred one at a time, so pass the assets' IDs in batches. The copies in the previous
 * provider's storage aren't deleted, because that provider is no longer configured. Delete them
 * yourself once you no longer need them.
 *
 * Run this workflow from a script, such as with `medusa exec`. Don't expose it on an API route, because it sends requests
 * to the URLs stored in the assets.
 *
 * @since 2.26.0
 *
 * @example
 * To transfer the public assets of all previous providers in batches:
 *
 * ```ts
 * const fileModuleService = container.resolve(Modules.FILE)
 * const assets = await fileModuleService.listAssets({
 *   provider_id: { $ne: fileModuleService.getActiveProviderId() },
 *   access: "public"
 * })
 *
 * for (let i = 0; i < assets.length; i += 50) {
 *   await transferAssetsWorkflow(container)
 *   .run({
 *     input: {
 *       ids: assets.slice(i, i + 50).map((asset) => asset.id)
 *     }
 *   })
 * }
 * ```
 *
 * @summary
 *
 * Move the files of assets to the active File Module Provider.
 */
export const transferAssetsWorkflow = createWorkflow(
  transferAssetsWorkflowId,
  (
    input: WorkflowData<TransferAssetsWorkflowInput>
  ): WorkflowResponse<FileTypes.AssetDTO[]> => {
    const { assets, changes } = transferAssetsStep(input)
    syncAssetUrlCopiesStep({ changes })

    return new WorkflowResponse(assets)
  }
)
