import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  refetchEntities,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"

/**
 * @since 2.25.4
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminProductVariantImageListParams>,
  res: MedusaResponse<HttpTypes.AdminProductVariantImageListResponse>
) => {
  const { id: productId, variant_id: variantId } = req.params

  const { data: images, metadata } = await refetchEntities({
    entity: "product_image",
    idOrFilter: { product_id: productId, variants: { id: variantId } },
    scope: req.scope,
    fields: req.queryConfig.fields,
    pagination: req.queryConfig.pagination,
  })

  res.json({
    images,
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  })
}
