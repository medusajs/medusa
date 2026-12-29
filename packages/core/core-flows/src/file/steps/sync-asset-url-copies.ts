import { MedusaModule } from "@medusajs/framework/modules-sdk"
import type {
  IFileModuleService,
  IProductModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  promiseAll,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PRODUCT_IMAGE_ASSET_REFERENCE } from "../../product/utils/product-image-assets"

/**
 * A change in an asset's URL.
 *
 * @since 2.25.8
 */
export type AssetUrlChange = {
  /**
   * The ID of the asset.
   */
  asset_id: string
  /**
   * The URL that the asset had before the change.
   */
  previous_url: string
  /**
   * The asset's new URL.
   */
  url: string
}

/**
 * The asset URL changes to apply to the records that hold a copy of the URLs.
 *
 * @since 2.25.8
 */
export type SyncAssetUrlCopiesStepInput = {
  /**
   * The changes in the assets' URLs.
   */
  changes: AssetUrlChange[]
}

type UrlCopies = {
  images: { id: string; url: string }[]
  products: { id: string; thumbnail: string }[]
  variants: { id: string; thumbnail: string }[]
}

async function saveUrlCopies(
  container: MedusaContainer,
  { images, products, variants }: UrlCopies
): Promise<void> {
  const service = container.resolve<IProductModuleService>(Modules.PRODUCT)

  if (images.length) {
    await service.updateProductImages(images)
  }

  if (products.length) {
    await service.upsertProducts(products)
  }

  if (variants.length) {
    await service.upsertProductVariants(variants)
  }
}

export const syncAssetUrlCopiesStepId = "sync-asset-url-copies"
/**
 * This step applies changes in assets' URLs to the records that hold a copy of them: the product
 * images that reference the assets, and the thumbnails of the images' products and variants if
 * they're set to the previous URL.
 *
 * If the Product Module isn't installed, the step does nothing.
 *
 * @since 2.25.8
 *
 * @example
 * syncAssetUrlCopiesStep({
 *   changes: [
 *     {
 *       asset_id: "asset_123",
 *       previous_url: "https://bucket.example.com/shirt.png",
 *       url: "https://cdn.example.com/shirt.png"
 *     }
 *   ]
 * })
 */
export const syncAssetUrlCopiesStep = createStep(
  syncAssetUrlCopiesStepId,
  async ({ changes }: SyncAssetUrlCopiesStepInput, { container }) => {
    if (!changes.length || !MedusaModule.isInstalled(Modules.PRODUCT)) {
      return new StepResponse(void 0)
    }

    const references = await container
      .resolve<IFileModuleService>(Modules.FILE)
      .listAssetReferences(
        {
          asset_id: changes.map((change) => change.asset_id),
          reference: PRODUCT_IMAGE_ASSET_REFERENCE,
        },
        { select: ["id", "asset_id", "reference_id"], take: null }
      )

    if (!references.length) {
      return new StepResponse(void 0)
    }

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: images } = await query.graph({
      entity: "product_image",
      fields: ["id", "url", "product_id"],
      filters: { id: references.map((r) => r.reference_id) },
    })

    const changesByAssetId = new Map(changes.map((c) => [c.asset_id, c]))
    const changesByImageId = new Map(
      references.map((r) => [r.reference_id, changesByAssetId.get(r.asset_id)!])
    )

    // A thumbnail only follows the assets of its own product's images.
    const newUrlsByProductId = new Map<string, Map<string, string>>()
    for (const image of images) {
      const { previous_url, url } = changesByImageId.get(image.id)!
      const newUrls = newUrlsByProductId.get(image.product_id!) ?? new Map()
      newUrlsByProductId.set(image.product_id!, newUrls.set(previous_url, url))
    }

    const productIds = [...newUrlsByProductId.keys()]

    // Cart and order line items also copy the thumbnail, but as a record of what the
    // customer bought at the time, so theirs is intentionally left as is.
    const [{ data: products }, variants] = await promiseAll([
      query.graph({
        entity: "product",
        fields: ["id", "thumbnail"],
        filters: { id: productIds },
      }),
      container
        .resolve<IProductModuleService>(Modules.PRODUCT)
        .listProductVariants(
          {
            product_id: productIds,
            thumbnail: changes.map((change) => change.previous_url),
          },
          { select: ["id", "thumbnail", "product_id"], take: null }
        ),
    ])

    const updated: UrlCopies = { images: [], products: [], variants: [] }
    const previous: UrlCopies = { images: [], products: [], variants: [] }

    for (const { id, url } of images) {
      updated.images.push({ id, url: changesByImageId.get(id)!.url })
      previous.images.push({ id, url })
    }

    for (const { id, thumbnail } of products) {
      const url = newUrlsByProductId.get(id)?.get(thumbnail!)
      if (url) {
        updated.products.push({ id, thumbnail: url })
        previous.products.push({ id, thumbnail: thumbnail! })
      }
    }

    for (const { id, thumbnail, product_id } of variants) {
      const url = newUrlsByProductId.get(product_id!)?.get(thumbnail!)
      if (url) {
        updated.variants.push({ id, thumbnail: url })
        previous.variants.push({ id, thumbnail: thumbnail! })
      }
    }

    try {
      await saveUrlCopies(container, updated)
    } catch (error) {
      // The compensation doesn't receive data when the step itself fails.
      await saveUrlCopies(container, previous)
      throw error
    }

    return new StepResponse(void 0, previous)
  },
  async (previous, { container }) => {
    if (!previous) {
      return
    }

    await saveUrlCopies(container, previous)
  }
)
