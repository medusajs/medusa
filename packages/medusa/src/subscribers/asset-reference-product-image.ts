import {
  DeletedAssetReference,
  PRODUCT_IMAGE_ASSET_REFERENCE,
  updateProductsWorkflow,
} from "@medusajs/core-flows"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  AssetReferenceWorkflowEvents,
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { SubscriberArgs, SubscriberConfig } from "../types/subscribers"

const LOCK_TIMEOUT_SECONDS = 30

/**
 * Removes a product image when its reference to an asset is deleted, such as when an admin user unlinks
 * the product from a file.
 */
export default async function assetReferenceProductImageHandler({
  event,
  container,
}: SubscriberArgs<DeletedAssetReference>) {
  const { reference, reference_id: imageId } = event.data

  if (
    reference !== PRODUCT_IMAGE_ASSET_REFERENCE ||
    !MedusaModule.isInstalled(Modules.FILE) ||
    !MedusaModule.isInstalled(Modules.PRODUCT)
  ) {
    return
  }

  try {
    await removeProductImage(imageId, container)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Failed to remove product image ${imageId} after its asset reference was deleted: ${error.message}`
      )
    // Rethrown so that event buses configured with multiple attempts retry it.
    throw error
  }
}

async function removeProductImage(imageId: string, container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [image],
  } = await query.graph({
    entity: "product_image",
    fields: ["id", "product_id"],
    filters: { id: imageId },
  })

  if (!image?.product_id) {
    return
  }

  const productId = image.product_id

  // The update replaces all of the product's images, so events of the same product must not run concurrently.
  await container.resolve(Modules.LOCKING).execute(
    `asset-reference-product-image:${productId}`,
    async () => {
      const {
        data: [product],
      } = await query.graph({
        entity: "product",
        fields: ["id", "images.id", "images.url", "images.rank"],
        filters: { id: productId },
      })
      const images = product?.images ?? []

      if (!images.some(({ id }) => id === imageId)) {
        return
      }

      await updateProductsWorkflow(container).run({
        input: {
          products: [
            {
              id: productId,
              images: images
                .filter(({ id }) => id !== imageId)
                .sort((a, b) => a.rank - b.rank)
                .map(({ id, url }) => ({ id, url })),
            },
          ],
        },
      })
    },
    { timeout: LOCK_TIMEOUT_SECONDS }
  )
}

export const config: SubscriberConfig = {
  event: AssetReferenceWorkflowEvents.DELETED,
  context: {
    subscriberId: "asset-reference-product-image",
  },
}
