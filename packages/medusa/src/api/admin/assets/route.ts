import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { getActiveProviderId, refetchAssets } from "./helpers"

/**
 * @since 2.25.8
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminAssetListParams>,
  res: MedusaResponse<HttpTypes.AdminAssetListResponse>
) => {
  const { assets, metadata } = await refetchAssets({
    idOrFilter: req.filterableFields,
    scope: req.scope,
    fields: req.queryConfig.fields,
    pagination: req.queryConfig.pagination,
    withDeleted: req.queryConfig.withDeleted,
  })

  res.json({
    assets,
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
    active_provider_id: getActiveProviderId(req.scope),
  })
}
