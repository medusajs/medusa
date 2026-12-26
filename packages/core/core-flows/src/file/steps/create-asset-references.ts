import type { FileTypes, IFileModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The asset references to create.
 *
 * @since 2.26.0
 */
export type CreateAssetReferencesStepInput = FileTypes.CreateAssetReferenceDTO[]

export const createAssetReferencesStepId = "create-asset-references"
/**
 * This step records that other records use one or more assets, which prevents the assets from being deleted.
 * References that already exist are returned as they are.
 *
 * Medusa creates the references of product images. Use this step in your own workflows to create those of your
 * custom data models. When a record stops using an asset or is deleted, remove its references with
 * {@link deleteAssetReferencesStep}.
 *
 * @since 2.26.0
 *
 * @example
 * For example, if you have a custom `brand` data model whose logo is an asset:
 *
 * ```ts
 * const data = createAssetReferencesStep([
 *   {
 *     asset_id: "asset_123",
 *     reference: "brand",
 *     reference_id: "brand_123"
 *   }
 * ])
 * ```
 */
export const createAssetReferencesStep = createStep(
  createAssetReferencesStepId,
  async (data: CreateAssetReferencesStepInput, { container }) => {
    if (!data.length) {
      return new StepResponse<FileTypes.AssetReferenceDTO[], string[]>([], [])
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const existing = await service.listAssetReferences(
      {
        asset_id: data.map((reference) => reference.asset_id),
        reference: data.map((reference) => reference.reference),
        reference_id: data.map((reference) => reference.reference_id),
      },
      { select: ["id"], take: null }
    )
    const existingIds = new Set(existing.map((reference) => reference.id))

    const references = await service.createAssetReferences(data)

    return new StepResponse(
      references,
      references
        .map((reference) => reference.id)
        .filter((id) => !existingIds.has(id))
    )
  },
  async (createdIds, { container }) => {
    if (!createdIds?.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    await service.deleteAssetReferences(createdIds)
  }
)
