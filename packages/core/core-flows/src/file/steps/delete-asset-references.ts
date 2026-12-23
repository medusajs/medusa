import { MedusaModule } from "@medusajs/framework/modules-sdk"
import type {
  CreateAssetReferenceDTO,
  IFileModuleService,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The asset references to delete, specified either by the records that use the assets
 * or by the references' IDs.
 *
 * @since 2.26.0
 */
export type DeleteAssetReferencesStepInput =
  | {
      /**
       * The snake-case name of the data model that uses the assets.
       *
       * @example
       * brand
       */
      reference: string
      /**
       * The IDs of the records that use the assets.
       */
      reference_id: string | string[]
      /**
       * The IDs of the assets that the records no longer use. If not passed, the
       * references to all of the records' assets are deleted.
       */
      asset_id?: string | string[]
    }
  | {
      /**
       * The IDs of the asset references.
       */
      ids: string[]
    }

/**
 * The details of a deleted asset reference.
 *
 * @since 2.26.0
 */
export type DeletedAssetReference = CreateAssetReferenceDTO & {
  /**
   * The ID that the asset reference had.
   */
  id: string
}

export const deleteAssetReferencesStepId = "delete-asset-references"
/**
 * This step deletes the references of records to the assets they use. The assets aren't deleted, but they can
 * be once they have no more references.
 *
 * Medusa deletes the references of product images. Use this step in your own workflows to delete those of your
 * custom data models, both when a record stops using an asset and when the record is deleted. Otherwise, the
 * asset can't be deleted.
 *
 * The step returns the details of the references that it deleted. If the File Module isn't installed, the step
 * does nothing.
 *
 * @since 2.26.0
 *
 * @example
 * For example, if you have a custom `brand` data model whose logo is an asset, use the
 * step when you delete a brand:
 *
 * ```ts
 * deleteAssetReferencesStep({
 *   reference: "brand",
 *   reference_id: "brand_123"
 * })
 * ```
 *
 * Or, if the brand only stops using one of its assets:
 *
 * ```ts
 * deleteAssetReferencesStep({
 *   reference: "brand",
 *   reference_id: "brand_123",
 *   asset_id: "asset_123"
 * })
 * ```
 */
export const deleteAssetReferencesStep = createStep(
  deleteAssetReferencesStepId,
  async (input: DeleteAssetReferencesStepInput, { container }) => {
    if (!MedusaModule.isInstalled(Modules.FILE)) {
      return new StepResponse<DeletedAssetReference[]>([])
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const references = await service.listAssetReferences(
      "ids" in input
        ? { id: input.ids }
        : {
            reference: input.reference,
            reference_id: input.reference_id,
            ...(input.asset_id ? { asset_id: input.asset_id } : {}),
          },
      { take: null }
    )

    if (!references.length) {
      return new StepResponse<DeletedAssetReference[]>([])
    }

    await service.deleteAssetReferences(
      references.map((reference) => reference.id)
    )

    const deleted: DeletedAssetReference[] = references.map(
      ({ id, asset_id, reference, reference_id }) => ({
        id,
        asset_id,
        reference,
        reference_id,
      })
    )

    return new StepResponse(deleted, deleted)
  },
  async (deleted, { container }) => {
    if (!deleted?.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    await service.createAssetReferences(deleted)
  }
)
