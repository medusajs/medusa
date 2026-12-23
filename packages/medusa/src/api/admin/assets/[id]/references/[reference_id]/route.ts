import { deleteAssetReferencesWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  refetchEntity,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

/**
 * The `reference_id` path parameter is the asset reference's own ID (`assetref_...`), not its `reference_id`
 * field, which is the ID of the record that uses the asset.
 *
 * @since 2.26.0
 */
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminAssetReferenceDeleteResponse>
) => {
  const { id: assetId, reference_id: id } = req.params

  const reference = await refetchEntity({
    entity: "asset_reference",
    idOrFilter: { id, asset_id: assetId },
    scope: req.scope,
    fields: ["id"],
  })

  if (!reference) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Asset reference with id: ${id} was not found for asset with id: ${assetId}`
    )
  }

  await deleteAssetReferencesWorkflow(req.scope).run({
    input: { ids: [id] },
  })

  res.json({
    id,
    object: "asset_reference",
    deleted: true,
  })
}
