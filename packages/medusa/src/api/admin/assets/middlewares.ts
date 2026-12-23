import {
  authorize,
  MiddlewareRoute,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import * as QueryConfig from "./query-config"
import { Entities } from "./query-config"
import {
  AdminGetAssetParams,
  AdminGetAssetReferencesParams,
  AdminGetAssetsParams,
  AdminUpdateAsset,
} from "./validators"

export const adminAssetRoutesMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/admin/assets/{*splat}",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/assets",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.read,
        },
      ]),
      validateAndTransformQuery(
        AdminGetAssetsParams,
        QueryConfig.listTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/assets/:id",
    middlewares: [
      validateAndTransformQuery(
        AdminGetAssetParams,
        QueryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/assets/:id/references",
    middlewares: [
      validateAndTransformQuery(
        AdminGetAssetReferencesParams,
        QueryConfig.listReferencesTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/assets/:id",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminUpdateAsset),
      validateAndTransformQuery(
        AdminGetAssetParams,
        QueryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/assets/:id/references/:reference_id",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.update,
        },
      ]),
    ],
  },
]
