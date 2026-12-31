import type { FileTypes } from "@medusajs/framework/types"
import { AssetWorkflowEvents } from "@medusajs/framework/utils"
import {
  createWorkflow,
  transform,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "../../common"
import { updateAssetsStep } from "../steps"

/**
 * The data to update assets.
 */
export type UpdateAssetsWorkflowInput = {
  /**
   * The assets to update.
   */
  assets: FileTypes.UpdateAssetDTO[]
}

export const updateAssetsWorkflowId = "update-assets"
/**
 * This workflow updates the filename, alternative text, or metadata of one or more assets. It
 * doesn't change the stored files. It emits the `asset.updated` event for each updated asset.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * update assets within your custom flows.
 *
 * @since 2.25.8
 *
 * @example
 * const { result } = await updateAssetsWorkflow(container)
 * .run({
 *   input: {
 *     assets: [
 *       {
 *         id: "asset_123",
 *         alt_text: "A red shirt"
 *       }
 *     ]
 *   }
 * })
 *
 * @summary
 *
 * Update one or more assets.
 */
export const updateAssetsWorkflow = createWorkflow(
  updateAssetsWorkflowId,
  (
    input: WorkflowData<UpdateAssetsWorkflowInput>
  ): WorkflowResponse<FileTypes.AssetDTO[]> => {
    const updatedAssets = updateAssetsStep(input)

    const assetIdEvents = transform({ updatedAssets }, ({ updatedAssets }) =>
      updatedAssets.map(({ id }) => ({ id }))
    )

    emitEventStep({
      eventName: AssetWorkflowEvents.UPDATED,
      data: assetIdEvents,
    })

    return new WorkflowResponse(updatedAssets)
  }
)
