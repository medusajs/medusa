import type {
  CreateAssetReferenceDTO,
  IFileModuleService,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  deduplicate,
  Modules,
  PRODUCT_IMAGE_ASSET_REFERENCE,
  promiseAll,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The products whose images should reference their assets.
 *
 * @since 2.25.8
 */
export type GetProductImageAssetReferenceChangesStepInput = {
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

/**
 * The changes to make to the asset references of product images.
 *
 * @since 2.25.8
 */
export type ProductImageAssetReferenceChanges = {
  /**
   * The asset references to create.
   */
  to_create: CreateAssetReferenceDTO[]
  /**
   * The IDs of the asset references to delete.
   */
  to_delete: string[]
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

const NO_CHANGES: ProductImageAssetReferenceChanges = {
  to_create: [],
  to_delete: [],
}

export const getProductImageAssetReferenceChangesStepId =
  "get-product-image-asset-reference-changes"
/**
 * This step retrieves the asset references to create and delete so that each image of the specified products
 * only references the asset that has the same URL. It doesn't make the changes.
 *
 * @since 2.25.8
 *
 * @example
 * const changes = getProductImageAssetReferenceChangesStep({
 *   product_ids: ["prod_123"],
 *   previous_image_ids: ["img_123"]
 * })
 */
export const getProductImageAssetReferenceChangesStep = createStep(
  getProductImageAssetReferenceChangesStepId,
  async (
    data: GetProductImageAssetReferenceChangesStepInput,
    { container }
  ) => {
    if (!data.product_ids.length && !data.previous_image_ids?.length) {
      return new StepResponse(NO_CHANGES)
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)
    const query = container.resolve(ContainerRegistrationKeys.QUERY)

    const { data: images } = await query.graph({
      entity: "product_image",
      fields: ["id", "url"],
      filters: { product_id: data.product_ids },
    })

    const imageIds = deduplicate([
      ...images.map((image) => image.id),
      ...(data.previous_image_ids ?? []),
    ])

    if (!imageIds.length) {
      return new StepResponse(NO_CHANGES)
    }

    const [assetIdsByUrl, currentReferences] = await promiseAll([
      getAssetIdsByUrl(service, deduplicate(images.map((image) => image.url))),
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
    const to_create = [...assetIdsByImageId].flatMap(([imageId, asset_id]) =>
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
    const to_delete = currentReferences
      .filter((reference) => !isCurrent(reference))
      .map(({ id }) => id)

    return new StepResponse({ to_create, to_delete })
  }
)
