import type { FileTypes } from "@medusajs/framework/types"
import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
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
 * doesn't change the stored files.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * update assets within your custom flows.
 *
 * @since 2.26.0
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
    return new WorkflowResponse(updateAssetsStep(input))
  }
)
