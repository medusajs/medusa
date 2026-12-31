import type {
  IProductModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  promiseAll,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * A change in an asset's URL.
 *
 * @since 2.25.8
 */
export type AssetUrlChange = {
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
 * The asset URL changes to apply to the products that hold a copy of the URLs.
 *
 * @since 2.25.8
 */
export type SyncAssetUrlProductCopiesStepInput = {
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
  const updates: Promise<unknown>[] = []

  if (images.length) {
    updates.push(service.updateProductImages(images))
  }

  if (products.length) {
    updates.push(service.upsertProducts(products))
  }

  if (variants.length) {
    updates.push(service.upsertProductVariants(variants))
  }

  await promiseAll(updates)
}

export const syncAssetUrlProductCopiesStepId = "sync-asset-url-product-copies"
/**
 * This step applies changes in assets' URLs to the product images, product thumbnails, and product variant
 * thumbnails that are set to a previous URL. Other data models that hold a copy of the URLs, such as custom
 * ones, aren't updated.
 *
 * @since 2.25.8
 *
 * @example
 * syncAssetUrlProductCopiesStep({
 *   changes: [
 *     {
 *       previous_url: "https://bucket.example.com/shirt.png",
 *       url: "https://cdn.example.com/shirt.png"
 *     }
 *   ]
 * })
 */
export const syncAssetUrlProductCopiesStep = createStep(
  syncAssetUrlProductCopiesStepId,
  async ({ changes }: SyncAssetUrlProductCopiesStepInput, { container }) => {
    if (!changes.length) {
      return new StepResponse(void 0)
    }

    const newUrls = new Map(changes.map((c) => [c.previous_url, c.url]))
    const previousUrls = [...newUrls.keys()]
    const query = container.resolve(ContainerRegistrationKeys.QUERY)

    // The records are retrieved so that the compensation only restores these: others may already be set to
    // a new URL, so it can't select them by it.
    //
    // Cart and order line items also copy the thumbnail, but as a record of what the
    // customer bought at the time, so theirs is intentionally left as is.
    const [images, products, variants] = await promiseAll([
      query.graph({
        entity: "product_image",
        fields: ["id", "url"],
        filters: { url: previousUrls },
      }),
      query.graph({
        entity: "product",
        fields: ["id", "thumbnail"],
        filters: { thumbnail: previousUrls },
      }),
      query.graph({
        entity: "product_variant",
        fields: ["id", "thumbnail"],
        filters: { thumbnail: previousUrls },
      }),
    ])

    const previous: UrlCopies = {
      images: images.data,
      products: products.data,
      variants: variants.data,
    }
    const withNewThumbnail = ({
      id,
      thumbnail,
    }: UrlCopies["products"][number]) => ({
      id,
      thumbnail: newUrls.get(thumbnail)!,
    })

    try {
      await saveUrlCopies(container, {
        images: previous.images.map(({ id, url }) => ({
          id,
          url: newUrls.get(url)!,
        })),
        products: previous.products.map(withNewThumbnail),
        variants: previous.variants.map(withNewThumbnail),
      })
    } catch (error) {
      // Some of the records may have been updated, so the compensation restores them.
      return StepResponse.permanentFailure(error.message, previous)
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
