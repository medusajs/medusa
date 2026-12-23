import type { FileTypes } from "@medusajs/framework/types"
import {
  createWorkflow,
  transform,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "../../common"
import {
  AssetUrlChange,
  relocateAssetsStep,
  syncAssetUrlCopiesStep,
} from "../steps"

/**
 * The data to rewrite the URLs of assets.
 *
 * @since 2.26.0
 */
export type RewriteAssetUrlsWorkflowInput = {
  /**
   * The assets whose URLs to rewrite.
   */
  assets: {
    /**
     * The ID of the asset.
     */
    id: string
    /**
     * The new URL of the asset's file.
     */
    url: string
  }[]
}

function getUrlChanges({
  input,
  currentAssets,
}: {
  input: RewriteAssetUrlsWorkflowInput
  currentAssets: { id: string; url: string }[]
}): AssetUrlChange[] {
  const newUrls = new Map(input.assets.map(({ id, url }) => [id, url]))

  return currentAssets
    .map((asset) => ({
      asset_id: asset.id,
      previous_url: asset.url,
      url: newUrls.get(asset.id)!,
    }))
    .filter((change) => change.url !== change.previous_url)
}

export const rewriteAssetUrlsWorkflowId = "rewrite-asset-urls"
/**
 * This workflow changes the URLs of one or more assets whose files didn't move. For example, use it after
 * you put a CDN in front of your storage or change its domain. To move the files to another
 * File Module Provider, use the `transferAssetsWorkflow` instead.
 *
 * The product images that use the assets are updated too, and so are the thumbnails of their products and
 * variants if they're set to the previous URL. The thumbnails of cart and order line items don't change.
 *
 * Assets that already have the specified URL are skipped, and aren't returned. The workflow doesn't check that
 * the new URLs work.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * rewrite asset URLs within your custom flows.
 *
 * @since 2.26.0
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
 * const { result } = await rewriteAssetUrlsWorkflow(container)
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
 * @summary
 *
 * Change the URLs of assets, and of the product images that use them.
 */
export const rewriteAssetUrlsWorkflow = createWorkflow(
  rewriteAssetUrlsWorkflowId,
  (
    input: WorkflowData<RewriteAssetUrlsWorkflowInput>
  ): WorkflowResponse<FileTypes.AssetDTO[]> => {
    const ids = transform({ input }, ({ input }) => [
      ...new Set(input.assets.map((asset) => asset.id)),
    ])

    const { data: currentAssets } = useQueryGraphStep({
      entity: "asset",
      fields: ["id", "url"],
      filters: { id: ids },
      options: { throwIfKeyNotFound: true },
    }).config({ name: "get-assets" })

    const changes = transform({ input, currentAssets }, getUrlChanges)
    const toRelocate = transform({ changes }, ({ changes }) =>
      changes.map(({ asset_id, url }) => ({ id: asset_id, url }))
    )

    const assets = relocateAssetsStep({ assets: toRelocate })
    syncAssetUrlCopiesStep({ changes })

    return new WorkflowResponse(assets)
  }
)
