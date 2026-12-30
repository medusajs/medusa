import { isPresent } from "@medusajs/utils"
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "../types"
import {
  createRequestRbacFilter,
  validateFilterPaths,
} from "./policies/request-rbac-filter"

/**
 * Transforms a flat query param that filters by a linked module's field
 * (e.g. `sales_channel_id`) into a nested Query filter object along
 * `relationPath` (e.g. `{ product: { sales_channels: { id } } }`), so
 * `query.graph` can apply it through cross-module joins.
 *
 * When the request is governed by RBAC and its query config sets an `entity`,
 * the filter is rejected if the actor can't read the entities on `relationPath`.
 *
 * @example
 * applyCrossModuleFilter({
 *   filterableField: "sales_channel_id",
 *   relationPath: "product.sales_channels.id",
 * })
 */
export function applyCrossModuleFilter({
  filterableField,
  relationPath,
}: {
  filterableField: string
  relationPath: string
}) {
  return async function crossModuleFilter(
    req: MedusaRequest,
    _: MedusaResponse,
    next: MedusaNextFunction
  ) {
    const filters: Record<string, any> = req.filterableFields

    if (!isPresent(filters?.[filterableField])) {
      return next()
    }

    const rbacFilter = createRequestRbacFilter(req)
    const entity = (req.queryConfig as { entity?: string } | undefined)?.entity

    if (rbacFilter && entity) {
      await validateFilterPaths({
        rbacFilter,
        entity,
        paths: [relationPath],
        filterName: filterableField,
      })
    }

    const value = filters[filterableField]
    delete filters[filterableField]

    const segments = relationPath.split(".")
    const field = segments.pop()!

    let node = filters
    for (const segment of segments) {
      node[segment] ??= {}
      node = node[segment]
    }
    node[field] = value

    return next()
  }
}
