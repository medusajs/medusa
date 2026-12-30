import type {
  CreateAssetReferenceDTO,
  IFileModuleService,
} from "@medusajs/framework/types"
import {
  deduplicate,
  Modules,
  PRODUCT_IMAGE_ASSET_REFERENCE,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

type ProductImage = {
  /**
   * The ID of the image.
   */
  id: string
  /**
   * The URL of the image.
   */
  url: string
}

/**
 * The images of created or updated products.
 *
 * @since 2.25.8
 */
export type GetProductImageAssetReferenceChangesStepInput = {
  /**
   * The images that the products have.
   */
  images: ProductImage[]
  /**
   * The images that the products had before they were updated.
   */
  previous_images?: ProductImage[]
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
   * The IDs of the images whose asset references are outdated, as the images were removed or their URL changed.
   */
  outdated_image_ids: string[]
}

export const getProductImageAssetReferenceChangesStepId =
  "get-product-image-asset-reference-changes"
/**
 * This step compares the images that products have with the ones they had, and retrieves the asset references
 * to create and the images whose references are outdated. Images that keep their ID and URL keep their
 * reference, and no data is retrieved for them. The step doesn't make the changes.
 *
 * A new or changed image references the asset that has the same URL. If multiple assets have it, the oldest
 * is referenced.
 *
 * @since 2.25.8
 *
 * @example
 * const changes = getProductImageAssetReferenceChangesStep({
 *   images: [{ id: "img_123", url: "https://example.com/new.png" }],
 *   previous_images: [{ id: "img_123", url: "https://example.com/old.png" }]
 * })
 */
export const getProductImageAssetReferenceChangesStep = createStep(
  getProductImageAssetReferenceChangesStepId,
  async (
    data: GetProductImageAssetReferenceChangesStepInput,
    { container }
  ) => {
    const previousUrls = new Map(
      (data.previous_images ?? []).map((image) => [image.id, image.url])
    )
    const changedImages = data.images.filter(
      (image) => previousUrls.get(image.id) !== image.url
    )

    // The removed images, and the ones whose URL changed.
    const currentIds = new Set(data.images.map((image) => image.id))
    const changedIds = new Set(changedImages.map((image) => image.id))
    const outdated_image_ids = [...previousUrls.keys()].filter(
      (id) => !currentIds.has(id) || changedIds.has(id)
    )

    if (!changedImages.length) {
      return new StepResponse<ProductImageAssetReferenceChanges>({
        to_create: [],
        outdated_image_ids,
      })
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    const assets = await service.listAssets(
      { url: deduplicate(changedImages.map((image) => image.url)) },
      {
        select: ["id", "url"],
        order: { created_at: "DESC", id: "DESC" },
        take: null,
      }
    )
    // The last entry of a URL wins, which is the oldest asset.
    const assetIdsByUrl = new Map(assets.map((asset) => [asset.url, asset.id]))

    const to_create = changedImages.flatMap((image) => {
      const asset_id = assetIdsByUrl.get(image.url)

      return asset_id
        ? [
            {
              asset_id,
              reference: PRODUCT_IMAGE_ASSET_REFERENCE,
              reference_id: image.id,
            },
          ]
        : []
    })

    return new StepResponse<ProductImageAssetReferenceChanges>({
      to_create,
      outdated_image_ids,
    })
  }
)
