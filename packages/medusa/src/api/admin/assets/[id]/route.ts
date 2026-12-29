import { updateAssetsWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { getActiveProviderId, refetchAssets } from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminAssetParams>,
  res: MedusaResponse<HttpTypes.AdminAssetResponse>
) => {
  const {
    assets: [asset],
  } = await refetchAssets({
    idOrFilter: req.params.id,
    scope: req.scope,
    fields: req.queryConfig.fields,
    options: { throwIfKeyNotFound: true },
  })

  res.json({ asset, active_provider_id: getActiveProviderId(req.scope) })
}

/**
 * @since 2.26.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<
    HttpTypes.AdminUpdateAsset,
    HttpTypes.AdminAssetParams
  >,
  res: MedusaResponse<HttpTypes.AdminAssetResponse>
) => {
  const { id } = req.params

  await updateAssetsWorkflow(req.scope).run({
    input: { assets: [{ ...req.validatedBody, id }] },
  })

  const {
    assets: [asset],
  } = await refetchAssets({
    idOrFilter: id,
    scope: req.scope,
    fields: req.queryConfig.fields,
    options: { throwIfKeyNotFound: true },
  })

  res.json({ asset, active_provider_id: getActiveProviderId(req.scope) })
}
