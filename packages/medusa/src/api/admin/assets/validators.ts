import { z } from "@medusajs/framework/zod"
import { applyAndAndOrOperators } from "../../utils/common-validators"
import {
  createFindParams,
  createOperatorMap,
  createSelectParams,
} from "../../utils/validators"

const accessEnum = z.enum(["public", "private"])

export type AdminGetAssetParamsType = z.infer<typeof AdminGetAssetParams>
export const AdminGetAssetParams = createSelectParams()

export const AdminGetAssetsParamsFields = z.object({
  q: z.string().optional(),
  id: createOperatorMap().optional(),
  mime_type: createOperatorMap().optional(),
  access: z.union([accessEnum, z.array(accessEnum)]).optional(),
  provider_id: createOperatorMap().optional(),
  created_at: createOperatorMap().optional(),
  updated_at: createOperatorMap().optional(),
})

export type AdminGetAssetsParamsType = z.infer<typeof AdminGetAssetsParams>
export const AdminGetAssetsParams = createFindParams({
  limit: 20,
  offset: 0,
})
  .merge(AdminGetAssetsParamsFields)
  .merge(applyAndAndOrOperators(AdminGetAssetsParamsFields))

export type AdminGetAssetReferencesParamsType = z.infer<
  typeof AdminGetAssetReferencesParams
>
export const AdminGetAssetReferencesParams = createFindParams({
  limit: 50,
  offset: 0,
}).merge(
  z.object({
    reference: z.union([z.string(), z.array(z.string())]).optional(),
  })
)

export type AdminUpdateAssetType = z.infer<typeof AdminUpdateAsset>
export const AdminUpdateAsset = z
  .object({
    filename: z.string().min(1).optional(),
    alt_text: z.string().nullish(),
    metadata: z.record(z.string(), z.unknown()).nullish(),
  })
  .strict()
