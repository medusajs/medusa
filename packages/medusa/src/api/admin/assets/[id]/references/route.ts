import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  refetchEntities,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { refetchAsset } from "../../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminAssetReferenceParams>,
  res: MedusaResponse<HttpTypes.AdminAssetReferencesResponse>
) => {
  const { id } = req.params

  await refetchAsset(id, req.scope, ["id"])

  const { data: references, metadata } = await refetchEntities({
    entity: "asset_reference",
    idOrFilter: { ...req.filterableFields, asset_id: id },
    scope: req.scope,
    fields: req.queryConfig.fields,
    pagination: req.queryConfig.pagination,
  })

  res.json({
    references,
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  })
}
