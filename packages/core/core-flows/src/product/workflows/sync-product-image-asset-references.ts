import {
  createWorkflow,
  when,
  WorkflowData,
} from "@medusajs/framework/workflows-sdk"
import {
  createAssetReferencesStep,
  deleteAssetReferencesStep,
} from "../../file"
import {
  getProductImageAssetReferenceChangesStep,
  GetProductImageAssetReferenceChangesStepInput,
} from "../steps/get-product-image-asset-reference-changes"

/**
 * The products whose images should reference their assets.
 *
 * @since 2.25.8
 */
export type SyncProductImageAssetReferencesWorkflowInput =
  GetProductImageAssetReferenceChangesStepInput

export const syncProductImageAssetReferencesWorkflowId =
  "sync-product-image-asset-references"
/**
 * This workflow makes each image of the specified products reference the asset that has the same URL, and
 * deletes the references that no longer match. The assets and their files are never deleted. It's used by the
 * {@link createProductsWorkflow} and {@link updateProductsWorkflow}.
 *
 * You can use this workflow within your own customizations or custom workflows, for example, after you change
 * product images without the workflows above.
 *
 * @since 2.25.8
 *
 * @example
 * await syncProductImageAssetReferencesWorkflow(container)
 * .run({
 *   input: {
 *     product_ids: ["prod_123"],
 *     previous_image_ids: ["img_123"]
 *   }
 * })
 *
 * @summary
 *
 * Sync the asset references of product images.
 */
export const syncProductImageAssetReferencesWorkflow = createWorkflow(
  syncProductImageAssetReferencesWorkflowId,
  (input: WorkflowData<SyncProductImageAssetReferencesWorkflowInput>): void => {
    const changes = getProductImageAssetReferenceChangesStep(input)

    createAssetReferencesStep(changes.to_create)

    when(changes, ({ to_delete }) => !!to_delete.length).then(() => {
      deleteAssetReferencesStep({ ids: changes.to_delete })
    })
  }
)
