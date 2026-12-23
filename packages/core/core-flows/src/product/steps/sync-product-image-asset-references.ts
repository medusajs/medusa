import { MedusaModule } from "@medusajs/framework/modules-sdk"
import type { IFileModuleService } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  promiseAll,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PRODUCT_IMAGE_ASSET_REFERENCE } from "../utils/product-image-assets"

/**
 * The products whose images should reference their assets.
 *
 * @since 2.26.0
 */
export type SyncProductImageAssetReferencesStepInput = {
  /**
   * The IDs of the products.
   */
  product_ids: string[]
  /**
   * The IDs of the images that the products had before they were updated. The references of those
   * that no longer exist are deleted.
   */
  previous_image_ids?: string[]
}

// If multiple assets have the same URL, the oldest is used.
async function getAssetIdsByUrl(
  service: IFileModuleService,
  urls: string[]
): Promise<Map<string, string>> {
  if (!urls.length) {
    return new Map()
  }

  const assets = await service.listAssets(
    { url: urls },
    {
      select: ["id", "url"],
      order: { created_at: "DESC", id: "DESC" },
      take: null,
    }
  )

  // The last entry of a URL wins, which is the oldest asset.
  return new Map(assets.map((asset) => [asset.url, asset.id]))
}

export const syncProductImageAssetReferencesStepId =
  "sync-product-image-asset-references"
/**
 * This step makes each image of the specified products reference the asset that has the same URL, and
 * deletes the references that no longer match. The assets and their files are never deleted.
 *
 * If the File Module isn't installed, the step does nothing.
 *
 * @since 2.26.0
 *
 * @example
 * syncProductImageAssetReferencesStep({
 *   product_ids: ["prod_123"],
 *   previous_image_ids: ["img_123"]
 * })
 */
export const syncProductImageAssetReferencesStep = createStep(
  syncProductImageAssetReferencesStepId,
  async (data: SyncProductImageAssetReferencesStepInput, { container }) => {
    if (
      (!data.product_ids.length && !data.previous_image_ids?.length) ||
      !MedusaModule.isInstalled(Modules.FILE)
    ) {
      return new StepResponse(void 0)
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)
    const query = container.resolve(ContainerRegistrationKeys.QUERY)

    const { data: images } = await query.graph({
      entity: "product_image",
      fields: ["id", "url"],
      filters: { product_id: data.product_ids },
    })

    const imageIds = [
      ...new Set([
        ...images.map((image) => image.id),
        ...(data.previous_image_ids ?? []),
      ]),
    ]

    if (!imageIds.length) {
      return new StepResponse(void 0)
    }

    const [assetIdsByUrl, currentReferences] = await promiseAll([
      getAssetIdsByUrl(service, [...new Set(images.map((image) => image.url))]),
      service.listAssetReferences(
        { reference: PRODUCT_IMAGE_ASSET_REFERENCE, reference_id: imageIds },
        { take: null }
      ),
    ])

    const assetIdsByImageId = new Map(
      images.map((image) => [image.id, assetIdsByUrl.get(image.url)])
    )
    const isCurrent = (reference: { asset_id: string; reference_id: string }) =>
      assetIdsByImageId.get(reference.reference_id) === reference.asset_id

    const referencedImageIds = new Set(
      currentReferences.filter(isCurrent).map((r) => r.reference_id)
    )
    const deleted = currentReferences
      .filter((reference) => !isCurrent(reference))
      .map(({ id, asset_id, reference, reference_id }) => ({
        id,
        asset_id,
        reference,
        reference_id,
      }))
    const toCreate = [...assetIdsByImageId].flatMap(([imageId, asset_id]) =>
      asset_id && !referencedImageIds.has(imageId)
        ? [
            {
              asset_id,
              reference: PRODUCT_IMAGE_ASSET_REFERENCE,
              reference_id: imageId,
            },
          ]
        : []
    )

    const created = toCreate.length
      ? await service.createAssetReferences(toCreate)
      : []
    const createdIds = created.map((reference) => reference.id)

    if (deleted.length) {
      try {
        await service.deleteAssetReferences(deleted.map(({ id }) => id))
      } catch (error) {
        // The compensation doesn't receive data when the step itself fails.
        await service.deleteAssetReferences(createdIds)
        throw error
      }
    }

    return new StepResponse(void 0, { createdIds, deleted })
  },
  async (changes, { container }) => {
    if (!changes) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    if (changes.createdIds.length) {
      await service.deleteAssetReferences(changes.createdIds)
    }

    if (changes.deleted.length) {
      await service.createAssetReferences(changes.deleted)
    }
  }
)
