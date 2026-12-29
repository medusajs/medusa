import { updateAssetsWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import {
  getActiveProviderId,
  refetchAsset,
  withIdField,
  withReferenceCounts,
} from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminAssetParams>,
  res: MedusaResponse<HttpTypes.AdminAssetResponse>
) => {
  const [asset] = await withReferenceCounts(
    [
      await refetchAsset(
        req.params.id,
        req.scope,
        withIdField(req.queryConfig.fields)
      ),
    ],
    req.scope
  )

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

  const [asset] = await withReferenceCounts(
    [await refetchAsset(id, req.scope, withIdField(req.queryConfig.fields))],
    req.scope
  )

  res.json({ asset, active_provider_id: getActiveProviderId(req.scope) })
}
