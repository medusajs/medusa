import type {
  IProductModuleService,
  ProductTypes,
} from "@medusajs/framework/types"
import {
  arrayDifference,
  MedusaError,
  Modules,
  getSelectsAndRelationsFromObjectArray,
} from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { buildRestoreData } from "../../common/utils/build-restore-data"

/**
 * The details of the products update.
 */
export type UpdateProductsStepInput =
  | {
      /**
       * The filters to select the products to update.
       */
      selector: ProductTypes.FilterableProductProps
      /**
       * The data to update the products with.
       */
      update: ProductTypes.UpdateProductDTO
    }
  | {
      /**
       * The data to create or update products.
       */
      products: ProductTypes.UpsertProductDTO[]
    }

function buildProductRestoreData(
  product: ProductTypes.ProductDTO,
  update: ProductTypes.UpdateProductDTO
) {
  return {
    ...buildRestoreData(product, update),
    // Updating images can clear the product's thumbnail
    ...(update.images ? { thumbnail: product.thumbnail } : {}),
    // Always needed to restore the option links
    options: product.options,
  }
}

// Updating images clears the variants' thumbnails that are removed images. Products can have
// thousands of variants, so only the ones using those images are retrieved.
async function getVariantThumbnailsToRestore(
  service: IProductModuleService,
  products: ProductTypes.ProductDTO[],
  getUpdatedImages: (
    productId: string
  ) => ProductTypes.UpdateProductDTO["images"]
) {
  const productIds: string[] = []
  const removedUrls: string[] = []

  for (const product of products) {
    const updatedImages = getUpdatedImages(product.id)
    const urls = updatedImages
      ? arrayDifference(
          product.images.map((image) => image.url),
          updatedImages.map((image) => image.url!)
        )
      : []

    if (urls.length) {
      productIds.push(product.id)
      removedUrls.push(...urls)
    }
  }

  if (!productIds.length) {
    return []
  }

  const variants = await service.listProductVariants(
    { product_id: productIds, thumbnail: [...new Set(removedUrls)] },
    { select: ["id", "thumbnail"] }
  )

  return variants.map(({ id, thumbnail }) => ({ id, thumbnail }))
}

export const updateProductsStepId = "update-products"
/**
 * This step updates one or more products.
 * 
 * @example
 * To update products by their ID:
 *
 * ```ts
 * const data = updateProductsStep({
 *   products: [
 *     {
 *       id: "prod_123",
 *       title: "Shirt"
 *     }
 *   ]
 * })
 * ```
 *
 * To update products matching a filter:
 *
 * ```ts
 * const data = updateProductsStep({
 *   selector: {
 *     collection_id: "collection_123",
 *   },
 *   update: {
 *     material: "cotton",
 *   }
 * })
 * ```
 */
export const updateProductsStep = createStep(
  updateProductsStepId,
  async (data: UpdateProductsStepInput, { container }) => {
    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)

    if ("products" in data) {
      if (data.products.some((p) => !p.id)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Product ID is required when doing a batch update of products"
        )
      }

      if (!data.products.length) {
        return new StepResponse([], {
          prevProducts: [],
          prevVariantThumbnails: [],
          targetOptionIdsByProductId: {},
        })
      }

      // Capture the prior option associations (with their value subsets) and
      // the option_ids the update targets for compensation
      const currentProducts = await service.listProducts(
        {
          id: data.products.map((p) => p.id) as string[],
        },
        { relations: ["options.values"] }
      )

      // Loaded apart from the products, whose rows are repeated for each image when sorting them.
      const productIdsWithImages = data.products
        .filter((p) => p.images)
        .map((p) => p.id as string)
      const productsWithImages = productIdsWithImages.length
        ? await service.listProducts(
            { id: productIdsWithImages },
            {
              select: ["id", "images.id", "images.url", "images.metadata"],
              relations: ["images"],
            }
          )
        : []
      const imagesByProductId = new Map(
        productsWithImages.map((product) => [product.id, product.images])
      )
      const prevProducts = currentProducts.map((product) => ({
        ...product,
        images: imagesByProductId.get(product.id) ?? [],
      }))

      const targetOptionIdsByProductId: Record<string, string[]> = {}
      for (const product of data.products) {
        if (product.option_ids !== undefined) {
          targetOptionIdsByProductId[product.id as string] = product.option_ids
        }
      }

      const updateById = new Map(
        data.products.map((product) => [product.id, product])
      )

      const prevVariantThumbnails = await getVariantThumbnailsToRestore(
        service,
        prevProducts,
        (productId) => updateById.get(productId)?.images
      )

      const products = await service.upsertProducts(data.products)
      return new StepResponse(products, {
        prevProducts: prevProducts.map((product) =>
          buildProductRestoreData(product, updateById.get(product.id) ?? {})
        ),
        prevVariantThumbnails,
        targetOptionIdsByProductId,
      })
    }

    const { selects, relations } = getSelectsAndRelationsFromObjectArray(
      [data.update],
      { objectFields: ["metadata"] }
    )

    if (data.update.images) {
      selects.push("thumbnail")
    }

    const prevProducts = await service.listProducts(data.selector, {
      select: selects,
      relations: [...new Set([...relations, "options.values"])],
    })

    const targetOptionIdsByProductId: Record<string, string[]> = {}
    if (data.update.option_ids !== undefined) {
      for (const product of prevProducts) {
        targetOptionIdsByProductId[product.id] = data.update.option_ids
      }
    }

    const prevVariantThumbnails = await getVariantThumbnailsToRestore(
      service,
      prevProducts,
      () => data.update.images
    )

    const products = await service.updateProducts(data.selector, data.update)
    return new StepResponse(products, {
      prevProducts: prevProducts.map((product) =>
        buildProductRestoreData(product, data.update)
      ),
      prevVariantThumbnails,
      targetOptionIdsByProductId,
    })
  },
  async (compensationData, { container }) => {
    const prevProducts = compensationData?.prevProducts ?? []
    const prevVariantThumbnails = compensationData?.prevVariantThumbnails ?? []
    const targetOptionIdsByProductId =
      compensationData?.targetOptionIdsByProductId ?? {}

    if (!prevProducts.length) {
      return
    }

    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)

    // Revert the products' scalar fields. We omit option links here and
    // reconcile them explicitly below so we can restore the exact value subsets
    await service.upsertProducts(
      prevProducts.map((product) => {
        const { options: _options, ...rest } = product
        return rest
      })
    )

    if (prevVariantThumbnails.length) {
      // Variants the update deleted aren't always restored, and updating them throws.
      const variants = await service.listProductVariants(
        { id: prevVariantThumbnails.map((variant) => variant.id) },
        { select: ["id"] }
      )
      const variantIds = new Set(variants.map((variant) => variant.id))

      await service.upsertProductVariants(
        prevVariantThumbnails.filter((variant) => variantIds.has(variant.id))
      )
    }

    // Reconcile option links by diffing the prior associations against the
    // option_ids the update targeted (captured at invoke).
    const unlinkPairs: { product_id: string; product_option_id: string }[] = []
    const relinkLinks: {
      product_id: string
      product_option_id: string
      product_option_value_ids: string[]
    }[] = []

    for (const product of prevProducts) {
      const targetOptionIds = targetOptionIdsByProductId[product.id]
      if (!targetOptionIds) {
        continue
      }

      const priorOptions = product.options ?? []
      const priorOptionIds = priorOptions.map((option) => option.id)

      // Options the update added (in target, not before) → unlink.
      for (const optionId of arrayDifference(targetOptionIds, priorOptionIds)) {
        unlinkPairs.push({
          product_id: product.id,
          product_option_id: optionId,
        })
      }

      // Options the update dropped (before, not in target) → restore + re-link
      // with the exact values the product had.
      const droppedOptionIds = new Set(
        arrayDifference(priorOptionIds, targetOptionIds)
      )
      for (const option of priorOptions) {
        if (droppedOptionIds.has(option.id)) {
          relinkLinks.push({
            product_id: product.id,
            product_option_id: option.id,
            product_option_value_ids: (option.values ?? []).map(
              (value) => value.id
            ),
          })
        }
      }
    }

    if (unlinkPairs.length) {
      await service.removeProductOptionFromProduct(unlinkPairs)
    }

    if (relinkLinks.length) {
      const optionIds = [
        ...new Set(relinkLinks.map((link) => link.product_option_id)),
      ]
      // Restoring un-soft-deletes orphaned exclusive options; no-op otherwise.
      await service.restoreProductOptions(optionIds)
      await service.addProductOptionToProduct(relinkLinks)
    }

    // The update ranked the options it kept, and re-linked options are placed
    // last: put the products' options back in their prior order.
    const priorOptionOrders = prevProducts
      .filter((product) => targetOptionIdsByProductId[product.id])
      .map((product) => ({
        id: product.id,
        option_ids: (product.options ?? []).map((option) => option.id),
      }))

    if (priorOptionOrders.length) {
      await service.upsertProducts(priorOptionOrders)
    }
  }
)
