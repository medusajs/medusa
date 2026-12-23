import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  refetchEntities,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import {
  getActiveProviderId,
  withIdField,
  withReferenceCounts,
} from "./helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminAssetListParams>,
  res: MedusaResponse<HttpTypes.AdminAssetListResponse>
) => {
  const { data: assets, metadata } = await refetchEntities({
    entity: "asset",
    idOrFilter: req.filterableFields,
    scope: req.scope,
    fields: withIdField(req.queryConfig.fields),
    pagination: req.queryConfig.pagination,
    withDeleted: req.queryConfig.withDeleted,
  })

  res.json({
    assets: await withReferenceCounts(assets, req.scope),
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
    active_provider_id: getActiveProviderId(req.scope),
  })
}
