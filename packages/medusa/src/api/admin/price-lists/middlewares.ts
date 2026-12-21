import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import {
  authorize,
  authorizeIfNecessary,
  MiddlewareRoute,
} from "@medusajs/framework/http"
import type { BatchMethodRequest } from "@medusajs/framework/types"
import { PolicyOperation } from "@medusajs/framework/utils"
import { DEFAULT_BATCH_ENDPOINTS_SIZE_LIMIT } from "../../../utils/middlewares"
import { createBatchBody } from "../../utils/validators"
import * as QueryConfig from "./query-config"
import { Entities } from "./query-config"
import {
  AdminCreatePriceList,
  AdminCreatePriceListPrice,
  AdminCreatePriceListPriceType,
  AdminCreatePriceListType,
  AdminGetPriceListParams,
  AdminGetPriceListPriceParams,
  AdminGetPriceListPricesParams,
  AdminGetPriceListsParams,
  AdminRemoveProductsPriceList,
  AdminUpdatePriceList,
  AdminUpdatePriceListPrice,
  AdminUpdatePriceListPriceType,
} from "./validators"

type BatchPriceListPricesBody = BatchMethodRequest<
  AdminCreatePriceListPriceType,
  AdminUpdatePriceListPriceType
>

export const adminPriceListsRoutesMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/admin/price-lists/{*splat}",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    matcher: "/admin/price-lists/{*splat}/prices/{*splat}",
    middlewares: [
      authorize([
        {
          resource: Entities.price,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/price-lists",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.read,
        },
      ]),
      validateAndTransformQuery(
        AdminGetPriceListsParams,
        QueryConfig.listPriceListQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/price-lists/:id",
    middlewares: [
      validateAndTransformQuery(
        AdminGetPriceListParams,
        QueryConfig.retrivePriceListQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/price-lists",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.create,
        },
      ]),
      validateAndTransformBody(AdminCreatePriceList),
      authorizeIfNecessary<AdminCreatePriceListType>(
        (req) => !!req.validatedBody.prices?.length,
        { resource: Entities.price, operation: PolicyOperation.create }
      ),
      validateAndTransformQuery(
        AdminGetPriceListsParams,
        QueryConfig.retrivePriceListQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/price-lists/:id",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminUpdatePriceList),
      validateAndTransformQuery(
        AdminGetPriceListParams,
        QueryConfig.retrivePriceListQueryConfig
      ),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/price-lists/:id",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.delete,
        },
      ]),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/price-lists/:id/products",
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.update,
        },
        {
          resource: Entities.price,
          operation: PolicyOperation.delete,
        },
      ]),
      validateAndTransformBody(AdminRemoveProductsPriceList),
      validateAndTransformQuery(
        AdminGetPriceListParams,
        QueryConfig.listPriceListQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/price-lists/:id/prices",
    middlewares: [
      validateAndTransformQuery(
        AdminGetPriceListPricesParams,
        QueryConfig.listPriceListPriceQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/price-lists/:id/prices/batch",
    bodyParser: {
      sizeLimit: DEFAULT_BATCH_ENDPOINTS_SIZE_LIMIT,
    },
    middlewares: [
      authorize([
        {
          resource: Entities.price_list,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(
        createBatchBody(AdminCreatePriceListPrice, AdminUpdatePriceListPrice)
      ),
      authorizeIfNecessary<BatchPriceListPricesBody>(
        (req) => !!req.validatedBody.create?.length,
        { resource: Entities.price, operation: PolicyOperation.create }
      ),
      authorizeIfNecessary<BatchPriceListPricesBody>(
        (req) => !!req.validatedBody.update?.length,
        { resource: Entities.price, operation: PolicyOperation.update }
      ),
      authorizeIfNecessary<BatchPriceListPricesBody>(
        (req) => !!req.validatedBody.delete?.length,
        { resource: Entities.price, operation: PolicyOperation.delete }
      ),
      validateAndTransformQuery(
        AdminGetPriceListPriceParams,
        QueryConfig.listPriceListPriceQueryConfig
      ),
    ],
  },
]
