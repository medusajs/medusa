import { AssetReferenceWorkflowEvents } from "@medusajs/framework/utils"
import { createWorkflow, WorkflowData } from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "../../common"
import { deleteAssetReferencesStep } from "../steps"

/**
 * The data to delete asset references.
 */
export type DeleteAssetReferencesWorkflowInput = {
  /**
   * The IDs of the asset references to delete. These are the IDs of the references themselves, not
   * of the records that use the assets.
   */
  ids: string[]
}

export const deleteAssetReferencesWorkflowId = "delete-asset-references"
/**
 * This workflow deletes one or more asset references, which unlinks the records that use the assets from them.
 * The assets and their files aren't deleted.
 *
 * The workflow doesn't change the records themselves. Instead, it emits the `asset-reference.deleted` event for
 * each deleted reference, so that you can update your custom data model's record in a subscriber. Medusa removes
 * product images this way. If you're deleting a reference because its record changed or was deleted, use the
 * `deleteAssetReferencesStep` in the record's workflow instead, which doesn't emit the event.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * unlink records from assets within your custom flows.
 *
 * @since 2.26.0
 *
 * @example
 * const { result } = await deleteAssetReferencesWorkflow(container)
 * .run({
 *   input: {
 *     ids: ["assetref_123"]
 *   }
 * })
 *
 * @summary
 *
 * Delete references to assets.
 */
export const deleteAssetReferencesWorkflow = createWorkflow(
  deleteAssetReferencesWorkflowId,
  (
    input: WorkflowData<DeleteAssetReferencesWorkflowInput>
  ): WorkflowData<void> => {
    const deleted = deleteAssetReferencesStep({ ids: input.ids })

    // Emitted once per deleted reference, and not at all if none was deleted.
    emitEventStep({
      eventName: AssetReferenceWorkflowEvents.DELETED,
      data: deleted,
    })
  }
)
