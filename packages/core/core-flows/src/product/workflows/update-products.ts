import { updateProductVariantsStep } from "../steps/update-product-variants"
import { updateProductsStep } from "../steps/update-products"

import {
  AdditionalData,
  CreateMoneyAmountDTO,
  ProductTypes,
  UpdateProductVariantWorkflowInputDTO,
} from "@medusajs/framework/types"
import {
  Modules,
  ProductVariantWorkflowEvents,
  ProductWorkflowEvents,
  arrayDifference,
  isDefined,
} from "@medusajs/framework/utils"
import {
  WorkflowData,
  WorkflowResponse,
  createHook,
  createWorkflow,
  parallelize,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import {
  createRemoteLinkStep,
  dismissRemoteLinkStep,
  emitEventStep,
  useRemoteQueryStep,
} from "../../common"
import { upsertVariantPricesWorkflow } from "./upsert-variant-prices"
import { createProductVariantsDefaultInventoryStep } from "../steps/create-product-variants-default-inventory"
import { dismissProductVariantsInventoryStep } from "../steps/dismiss-product-variants-inventory"
import { syncProductImageAssetReferencesStep } from "../steps/sync-product-image-asset-references"

/**
 * Update products that match a specified selector, along with custom data that's passed to the workflow's hooks.
 */
export type UpdateProductsWorkflowInputSelector = {
  /**
   * The filters to find products to update.
   */
  selector: ProductTypes.FilterableProductProps
  /**
   * The data to update the products with.
   */
  update: Omit<ProductTypes.UpdateProductDTO, "variants"> & {
    /**
     * The sales channels that the products are available in.
     */
    sales_channels?: { id: string }[]
    /**
     * The variants to set. This replaces the products' full variant list, so existing variants
     * that aren't included are deleted. Pass a variant's `id` to update it, or omit the `id` to create a new variant.
     */
    variants?: UpdateProductVariantWorkflowInputDTO[]
    /**
     * The shipping profile to set.
     */
    shipping_profile_id?: string | null
  }
} & AdditionalData

/**
 * Update one or more products, along with custom data that's passed to the workflow's hooks.
 */
export type UpdateProductsWorkflowInputProducts = {
  /**
   * The products to update.
   */
  products: (Omit<ProductTypes.UpsertProductDTO, "variants"> & {
    /**
     * The sales channels that the products are available in.
     */
    sales_channels?: { id: string }[]
    /**
     * The variants to set. This replaces the product's full variant list, so existing variants
     * that aren't included are deleted. Pass a variant's `id` to update it, or omit the `id` to create a new variant.
     */
    variants?: UpdateProductVariantWorkflowInputDTO[]
    /**
     * The shipping profile to set.
     */
    shipping_profile_id?: string | null
  })[]
} & AdditionalData

/**
 * The data to update one or more products, along with custom data that's passed to the workflow's hooks.
 */
export type UpdateProductWorkflowInput =
  UpdateProductsWorkflowInputSelector | UpdateProductsWorkflowInputProducts

function prepareUpdateProductInput({
  input,
}: {
  input: UpdateProductWorkflowInput
}): UpdateProductWorkflowInput {
  if ("products" in input) {
    if (!input.products.length) {
      return { products: [] }
    }

    return {
      products: input.products.map((p) => ({
        ...p,
        sales_channels: undefined,
        shipping_profile_id: undefined,
        variants: p.variants?.map((v) => ({
          ...v,
          prices: undefined,
        })),
      })),
    }
  }

  return {
    selector: input.selector,
    update: {
      ...input.update,
      sales_channels: undefined,
      shipping_profile_id: undefined,
      variants: input.update?.variants?.map((v) => ({
        ...v,
        prices: undefined,
      })),
    },
  }
}

type ProductUpdate =
  | UpdateProductsWorkflowInputSelector["update"]
  | UpdateProductsWorkflowInputProducts["products"][number]

function getProductUpdateResolver(
  input: UpdateProductWorkflowInput
): (productId: string) => ProductUpdate | undefined {
  if ("products" in input) {
    const updatesById = new Map(input.products.map((p) => [p.id, p]))
    return (productId) => updatesById.get(productId)
  }

  return () => input.update
}

// The previous state is only needed for products that are updating their variants or images.
function preparePreviousProductsQuery({
  input,
}: {
  input: UpdateProductWorkflowInput
}) {
  const updates: ProductUpdate[] =
    "products" in input ? input.products : [input.update ?? {}]
  const hasImages = updates.some((update) => !!update.images)

  const fields = hasImages
    ? [
        "id",
        "thumbnail",
        "images.id",
        "images.url",
        "variants.id",
        "variants.thumbnail",
      ]
    : ["id", "variants.id"]

  if ("products" in input) {
    return {
      fields,
      variables: {
        filters: {
          id: input.products
            .filter((p) => !!p.variants || !!p.images)
            .map((p) => p.id),
        },
      },
    }
  }

  return {
    fields,
    variables: {
      filters:
        input.update?.variants || hasImages ? input.selector : { id: [] },
    },
  }
}

// This helper finds, for each product updating its images, the URLs that are no longer on any of its images.
function findRemovedImageUrls({
  input,
  previousProducts,
  updatedProducts,
}: {
  input: UpdateProductWorkflowInput
  previousProducts: ProductTypes.ProductDTO[]
  updatedProducts: ProductTypes.ProductDTO[]
}): { product_id: string; urls: string[] }[] {
  const getProductUpdate = getProductUpdateResolver(input)
  const updatedProductsById = new Map(updatedProducts.map((p) => [p.id, p]))

  return previousProducts.flatMap((previousProduct) => {
    const updatedProduct = updatedProductsById.get(previousProduct.id)

    if (!updatedProduct || !getProductUpdate(previousProduct.id)?.images) {
      return []
    }

    const urls = arrayDifference(
      (previousProduct.images ?? []).map((image) => image.url),
      (updatedProduct.images ?? []).map((image) => image.url)
    )

    return urls.length ? [{ product_id: previousProduct.id, urls }] : []
  })
}

// Only products updating their images can have asset references to create or delete.
function prepareImageAssetReferencesSync({
  input,
  previousProducts,
  updatedProducts,
}: {
  input: UpdateProductWorkflowInput
  previousProducts: ProductTypes.ProductDTO[]
  updatedProducts: ProductTypes.ProductDTO[]
}): { product_ids: string[]; previous_image_ids: string[] } {
  const getProductUpdate = getProductUpdateResolver(input)
  const updatesImages = (product: ProductTypes.ProductDTO) =>
    !!getProductUpdate(product.id)?.images

  return {
    product_ids: updatedProducts.filter(updatesImages).map((p) => p.id),
    previous_image_ids: previousProducts
      .filter(updatesImages)
      .flatMap((p) => (p.images ?? []).map((image) => image.id)),
  }
}

// This helper finds the products and variants whose thumbnail is a removed image, unless the update sets the thumbnail.
function findThumbnailsToClear({
  input,
  previousProducts,
  removedImageUrls,
}: {
  input: UpdateProductWorkflowInput
  previousProducts: ProductTypes.ProductDTO[]
  removedImageUrls: { product_id: string; urls: string[] }[]
}): { productIds: string[]; variantIds: string[] } {
  const getProductUpdate = getProductUpdateResolver(input)
  const previousProductsById = new Map(previousProducts.map((p) => [p.id, p]))

  const productIds: string[] = []
  const variantIds: string[] = []

  for (const { product_id, urls } of removedImageUrls) {
    const removedUrls = new Set<string | null>(urls)
    const product = previousProductsById.get(product_id)!
    const update = getProductUpdate(product_id)

    if (removedUrls.has(product.thumbnail) && !isDefined(update?.thumbnail)) {
      productIds.push(product_id)
    }

    const variantUpdatesById = new Map(update?.variants?.map((v) => [v.id, v]))

    for (const variant of product.variants ?? []) {
      // Variants missing from the update's variants were deleted by it.
      const isDeleted =
        !!update?.variants && !variantUpdatesById.has(variant.id)

      if (
        removedUrls.has(variant.thumbnail) &&
        !isDeleted &&
        !isDefined(variantUpdatesById.get(variant.id)?.thumbnail)
      ) {
        variantIds.push(variant.id)
      }
    }
  }

  return { productIds, variantIds }
}

function applyClearedThumbnails({
  updatedProducts,
  thumbnailsToClear,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  thumbnailsToClear: { productIds: string[]; variantIds: string[] }
}): ProductTypes.ProductDTO[] {
  const productIds = new Set(thumbnailsToClear.productIds)
  const variantIds = new Set(thumbnailsToClear.variantIds)

  if (!productIds.size && !variantIds.size) {
    return updatedProducts
  }

  return updatedProducts.map((product) => ({
    ...product,
    ...(productIds.has(product.id) ? { thumbnail: null } : {}),
    ...(product.variants
      ? {
          variants: product.variants.map((variant) =>
            variantIds.has(variant.id)
              ? { ...variant, thumbnail: null }
              : variant
          ),
        }
      : {}),
  }))
}

// This helper finds the IDs of products that have associated sales channels.
function findProductsWithSalesChannels({
  updatedProducts,
  input,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  input: UpdateProductWorkflowInput
}) {
  const productIds = updatedProducts.map((p) => p.id)

  if ("products" in input) {
    const discardedProductIds: string[] = input.products
      .filter((p) => !p.sales_channels)
      .map((p) => p.id as string)
    return arrayDifference(productIds, discardedProductIds)
  }

  return !input.update?.sales_channels ? [] : productIds
}

function findProductsWithShippingProfiles({
  updatedProducts,
  input,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  input: UpdateProductWorkflowInput
}) {
  const productIds = updatedProducts.map((p) => p.id)

  if ("products" in input) {
    const discardedProductIds: string[] = input.products
      .filter((p) => !isDefined(p.shipping_profile_id))
      .map((p) => p.id as string)
    return arrayDifference(productIds, discardedProductIds)
  }

  return !isDefined(input.update?.shipping_profile_id) ? [] : productIds
}

function prepareSalesChannelLinks({
  input,
  updatedProducts,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  input: UpdateProductWorkflowInput
}): Record<string, Record<string, any>>[] {
  if ("products" in input) {
    if (!input.products.length) {
      return []
    }

    return input.products
      .filter((p) => p.sales_channels)
      .flatMap((p) =>
        p.sales_channels!.map((sc) => ({
          [Modules.PRODUCT]: {
            product_id: p.id,
          },
          [Modules.SALES_CHANNEL]: {
            sales_channel_id: sc.id,
          },
        }))
      )
  }

  if (input.selector && input.update?.sales_channels?.length) {
    return updatedProducts.flatMap((p) =>
      input.update.sales_channels!.map((channel) => ({
        [Modules.PRODUCT]: {
          product_id: p.id,
        },
        [Modules.SALES_CHANNEL]: {
          sales_channel_id: channel.id,
        },
      }))
    )
  }

  return []
}

function prepareShippingProfileLinks({
  input,
  updatedProducts,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  input: UpdateProductWorkflowInput
}): Record<string, Record<string, any>>[] {
  if ("products" in input) {
    if (!input.products.length) {
      return []
    }

    return input.products
      .filter((p) => typeof p.shipping_profile_id === "string")
      .map((p) => ({
        [Modules.PRODUCT]: {
          product_id: p.id,
        },
        [Modules.FULFILLMENT]: {
          shipping_profile_id: p.shipping_profile_id,
        },
      }))
  }

  if (input.selector && typeof input.update?.shipping_profile_id === "string") {
    return updatedProducts.map((p) => ({
      [Modules.PRODUCT]: {
        product_id: p.id,
      },
      [Modules.FULFILLMENT]: {
        shipping_profile_id: input.update.shipping_profile_id,
      },
    }))
  }

  return []
}

function prepareVariantPrices({
  input,
  updatedProducts,
}: {
  updatedProducts: ProductTypes.ProductDTO[]
  input: UpdateProductWorkflowInput
}): {
  variant_id: string
  product_id: string
  prices?: CreateMoneyAmountDTO[]
}[] {
  if ("products" in input) {
    if (!input.products.length) {
      return []
    }

    // Note: We rely on the ordering of input and update here.
    return input.products.flatMap((product, i) => {
      if (!product.variants?.length) {
        return []
      }

      const updatedProduct = updatedProducts[i]
      return product.variants.map((variant, j) => {
        const updatedVariant = updatedProduct.variants[j]

        return {
          product_id: updatedProduct.id,
          variant_id: updatedVariant.id,
          prices: variant.prices as CreateMoneyAmountDTO[],
        }
      })
    })
  }

  if (input.selector && input.update?.variants?.length) {
    return updatedProducts.flatMap((p) => {
      return input.update.variants!.map((variant, i) => ({
        product_id: p.id,
        variant_id: p.variants[i].id,
        prices: variant.prices as CreateMoneyAmountDTO[],
      }))
    })
  }

  return []
}

function prepareToDeleteSalesChannelLinks({
  currentSalesChannelLinks,
}: {
  currentSalesChannelLinks: {
    product_id: string
    sales_channel_id: string
  }[]
}) {
  if (!currentSalesChannelLinks.length) {
    return []
  }

  return currentSalesChannelLinks.map(({ product_id, sales_channel_id }) => ({
    [Modules.PRODUCT]: {
      product_id,
    },
    [Modules.SALES_CHANNEL]: {
      sales_channel_id,
    },
  }))
}

function prepareToDeleteShippingProfileLinks({
  currentShippingProfileLinks,
}: {
  currentShippingProfileLinks: {
    product_id: string
    shipping_profile_id: string
  }[]
}) {
  if (!currentShippingProfileLinks.length) {
    return []
  }

  return currentShippingProfileLinks.map(
    ({ product_id, shipping_profile_id }) => ({
      [Modules.PRODUCT]: {
        product_id,
      },
      [Modules.FULFILLMENT]: {
        shipping_profile_id,
      },
    })
  )
}

export const updateProductsWorkflowId = "update-products"
/**
 * This workflow updates one or more products. It's used by the [Update Product Admin API Route](https://docs.medusajs.com/api/admin/products/update-a-product).
 *
 * This workflow has a hook that allows you to perform custom actions on the updated products. For example, you can pass under `additional_data` custom data that
 * allows you to update custom data models linked to the products.
 *
 * You can also use this workflow within your customizations or your own custom workflows, allowing you to wrap custom logic around product update.
 *
 * :::note
 *
 * Learn more about adding rules to the product variant's prices in the Pricing Module's
 * [Price Rules](https://docs.medusajs.com/resources/commerce-modules/pricing/price-rules) documentation.
 *
 * :::
 *
 * :::note
 *
 * If you pass `variants` for a product, they replace the product's full variant list. Existing variants that aren't in the list are deleted
 * without executing {@link deleteProductVariantsWorkflow} or its `productVariantsDeleted` hook. So, if you guard variant deletion in that hook,
 * apply the same guard before executing this workflow, as its `productsUpdated` hook only runs after the products are updated.
 *
 * :::
 *
 * @example
 * To update products by their IDs:
 *
 * ```ts
 * const { result } = await updateProductsWorkflow(container)
 * .run({
 *   input: {
 *     products: [
 *       {
 *         id: "prod_123",
 *         title: "Shirts"
 *       },
 *       {
 *         id: "prod_321",
 *         variants: [
 *           {
 *             id: "variant_123",
 *             options: {
 *               Size: "S"
 *             }
 *           }
 *         ]
 *       }
 *     ],
 *     additional_data: {
 *       erp_id: "erp_123"
 *     }
 *   }
 * })
 * ```
 *
 * You can also update products by a selector:
 *
 * ```ts
 * const { result } = await updateProductsWorkflow(container)
 * .run({
 *   input: {
 *     selector: {
 *       type_id: ["ptyp_123"]
 *     },
 *     update: {
 *       description: "This is a shirt product"
 *     },
 *     additional_data: {
 *       erp_id: "erp_123"
 *     }
 *   }
 * })
 * ```
 *
 * @summary
 *
 * Update one or more products with options and variants.
 *
 * @property hooks.productsUpdated - This hook is executed after the products are updated. You can consume this hook to perform custom actions on the updated products.
 */
export const updateProductsWorkflow = createWorkflow(
  updateProductsWorkflowId,
  (input: WorkflowData<UpdateProductWorkflowInput>) => {
    const previousProductsQuery = transform(
      { input },
      preparePreviousProductsQuery
    )
    const previousProducts = useRemoteQueryStep({
      entry_point: "product",
      fields: previousProductsQuery.fields,
      variables: previousProductsQuery.variables,
    }).config({ name: "get-previous-products-variants-step" })

    // We only get the variant ids of products that are updating the variants and prices.
    const previousVariantIds = transform(
      { input, previousProducts },
      (data): string[] => {
        const getProductUpdate = getProductUpdateResolver(data.input)

        return data.previousProducts
          .filter((p) => !!getProductUpdate(p.id)?.variants)
          .flatMap((p) => p.variants?.map((v) => v.id))
      }
    )

    const toUpdateInput = transform({ input }, prepareUpdateProductInput)
    const productsAfterUpdate = updateProductsStep(toUpdateInput)

    const imageAssetReferencesSync = transform(
      { input, previousProducts, updatedProducts: productsAfterUpdate },
      prepareImageAssetReferencesSync
    )
    syncProductImageAssetReferencesStep(imageAssetReferencesSync)

    const removedImageUrls = transform(
      { input, previousProducts, updatedProducts: productsAfterUpdate },
      findRemovedImageUrls
    )

    const thumbnailsToClear = transform(
      { input, previousProducts, removedImageUrls },
      findThumbnailsToClear
    )

    when(
      "should-clear-product-thumbnails",
      { thumbnailsToClear },
      (data) => data.thumbnailsToClear.productIds.length > 0
    ).then(() =>
      updateProductsStep({
        selector: { id: thumbnailsToClear.productIds },
        update: { thumbnail: null },
      }).config({ name: "clear-product-thumbnails-step" })
    )

    when(
      "should-clear-variant-thumbnails",
      { thumbnailsToClear },
      (data) => data.thumbnailsToClear.variantIds.length > 0
    ).then(() => {
      updateProductVariantsStep({
        selector: { id: thumbnailsToClear.variantIds },
        update: { thumbnail: null },
      }).config({ name: "clear-variant-thumbnails-step" })

      const variantIdEvents = transform({ thumbnailsToClear }, (data) =>
        data.thumbnailsToClear.variantIds.map((id) => ({ id }))
      )

      emitEventStep({
        eventName: ProductVariantWorkflowEvents.UPDATED,
        data: variantIdEvents,
      }).config({ name: "emit-cleared-variant-thumbnails-step" })
    })

    const updatedProducts = transform(
      { updatedProducts: productsAfterUpdate, thumbnailsToClear },
      applyClearedThumbnails
    )

    const { variantsToDismissInventory, variantsToCreateInventory } = transform(
      { input, updatedProducts },
      (data) => {
        const variantsToDismissInventory: string[] = []
        const variantsToCreateInventory: string[] = []

        const collect = (variant: {
          id?: string
          manage_inventory?: boolean
        }) => {
          if (!variant.id) {
            return
          }

          if (variant.manage_inventory === false) {
            variantsToDismissInventory.push(variant.id)
          } else if (variant.manage_inventory === true) {
            variantsToCreateInventory.push(variant.id)
          }
        }

        if ("products" in data.input) {
          for (const product of data.input.products) {
            for (const variant of product.variants ?? []) {
              collect(variant)
            }
          }
        } else if (data.input.update?.variants?.length) {
          for (const variant of data.input.update.variants) {
            collect(variant)
          }
        }

        return { variantsToDismissInventory, variantsToCreateInventory }
      }
    )

    parallelize(
      dismissProductVariantsInventoryStep({
        variantIds: variantsToDismissInventory,
      }),
      createProductVariantsDefaultInventoryStep({
        variantIds: variantsToCreateInventory,
      })
    )

    const salesChannelLinks = transform(
      { input, updatedProducts },
      prepareSalesChannelLinks
    )

    const shippingProfileLinks = transform(
      { input, updatedProducts },
      prepareShippingProfileLinks
    )

    const variantPrices = transform(
      { input, updatedProducts },
      prepareVariantPrices
    )

    const productsWithSalesChannels = transform(
      { updatedProducts, input },
      findProductsWithSalesChannels
    )

    const productsWithShippingProfiles = transform(
      { updatedProducts, input },
      findProductsWithShippingProfiles
    )

    const currentSalesChannelLinks = useRemoteQueryStep({
      entry_point: "product_sales_channel",
      fields: ["product_id", "sales_channel_id"],
      variables: { filters: { product_id: productsWithSalesChannels } },
    }).config({ name: "get-current-sales-channel-links-step" })

    const currentShippingProfileLinks = useRemoteQueryStep({
      entry_point: "product_shipping_profile",
      fields: ["product_id", "shipping_profile_id"],
      variables: { filters: { product_id: productsWithShippingProfiles } },
    }).config({ name: "get-current-shipping-profile-links-step" })

    const toDeleteSalesChannelLinks = transform(
      { currentSalesChannelLinks },
      prepareToDeleteSalesChannelLinks
    )

    const toDeleteShippingProfileLinks = transform(
      { currentShippingProfileLinks },
      prepareToDeleteShippingProfileLinks
    )

    upsertVariantPricesWorkflow.runAsStep({
      input: { variantPrices, previousVariantIds },
    })

    dismissRemoteLinkStep(toDeleteSalesChannelLinks).config({
      name: "delete-sales-channel-links-step",
    })

    dismissRemoteLinkStep(toDeleteShippingProfileLinks).config({
      name: "delete-shipping-profile-links-step",
    })

    const productIdEvents = transform(
      { updatedProducts },
      ({ updatedProducts }) => {
        return updatedProducts?.map((p) => {
          return { id: p.id }
        })
      }
    )

    parallelize(
      createRemoteLinkStep(salesChannelLinks).config({
        name: "create-sales-channel-links-step",
      }),
      createRemoteLinkStep(shippingProfileLinks).config({
        name: "create-shipping-profile-links-step",
      }),
      emitEventStep({
        eventName: ProductWorkflowEvents.UPDATED,
        data: productIdEvents,
      })
    )

    const productsUpdated = createHook("productsUpdated", {
      products: updatedProducts,
      additional_data: input.additional_data,
    })

    return new WorkflowResponse(updatedProducts, {
      hooks: [productsUpdated],
    })
  }
)
