import {
  authorize,
  MiddlewareRoute,
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { DEFAULT_BATCH_ENDPOINTS_SIZE_LIMIT } from "../../../utils"
import * as QueryConfig from "./query-config"
import { Entities } from "./query-config"
import {
  AdminBatchTranslations,
  AdminBatchTranslationSettings,
  AdminGetTranslationsParams,
  AdminTranslationEntitiesParams,
  AdminTranslationSettingsParams,
  AdminTranslationStatisticsParams,
} from "./validators"

export const adminTranslationsRoutesMiddlewares: MiddlewareRoute[] = [
  {
    // Match all translations routes except the settings subtree, which is
    // guarded by its own `translation_setting` policy below.
    matcher: /^\/admin\/translations(?!\/settings(\/|$))(\/.*)?$/i,
    middlewares: [
      authorize([
        {
          resource: Entities.translation,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    // Match the settings route itself and everything below it.
    matcher: /^\/admin\/translations\/settings(\/|$)/i,
    middlewares: [
      authorize([
        {
          resource: Entities.translation_setting,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/translations",
    middlewares: [
      validateAndTransformQuery(
        AdminGetTranslationsParams,
        QueryConfig.listTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/translations/batch",
    bodyParser: {
      sizeLimit: DEFAULT_BATCH_ENDPOINTS_SIZE_LIMIT,
    },
    middlewares: [
      authorize([
        {
          resource: Entities.translation,
          operation: [
            PolicyOperation.create,
            PolicyOperation.update,
            PolicyOperation.delete,
          ],
        },
      ]),
      validateAndTransformBody(AdminBatchTranslations),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/translations/statistics",
    middlewares: [
      validateAndTransformQuery(AdminTranslationStatisticsParams, {}),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/translations/settings",
    middlewares: [
      validateAndTransformQuery(AdminTranslationSettingsParams, {}),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/translations/settings/batch",
    middlewares: [
      authorize([
        {
          resource: Entities.translation_setting,
          operation: [
            PolicyOperation.create,
            PolicyOperation.update,
            PolicyOperation.delete,
          ],
        },
      ]),
      validateAndTransformBody(AdminBatchTranslationSettings),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/translations/entities",
    middlewares: [
      validateAndTransformQuery(
        AdminTranslationEntitiesParams,
        QueryConfig.listTransformQueryConfig
      ),
    ],
  },
]
