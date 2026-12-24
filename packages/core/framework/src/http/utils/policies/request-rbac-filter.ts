import { MedusaModule } from "@medusajs/modules-sdk"
import { MedusaError, Modules } from "@medusajs/utils"
import type { RbacContext } from "@medusajs/types"
import { listRolePermissions } from "../../../policies/has-permission"
import type { AuthContext, MedusaRequest } from "../../types"
import { resolveRoles } from "../resolve-roles"
import { RBACFieldFilter } from "./rbac-field-filter"

type RbacRequest = MedusaRequest & {
  auth_context?: AuthContext
  rbac_context?: RbacContext
}

/**
 * Builds the RBAC field filter for a request's actor, or returns `undefined`
 * when the request isn't governed by RBAC.
 */
export function createRequestRbacFilter(
  req?: RbacRequest
): RBACFieldFilter | undefined {
  if (
    !req?.rbac_context?.policies?.length ||
    !req.auth_context ||
    !MedusaModule.isInstalled(Modules.RBAC)
  ) {
    return
  }

  return new RBACFieldFilter({
    getPermissions: async () =>
      req.rbac_context?.permissions ??
      listRolePermissions({
        roles:
          req.rbac_context?.role_ids ??
          (await resolveRoles({
            authContext: req.auth_context!,
            container: req.scope,
            scope: req.rbac_context?.scope,
          })),
        container: req.scope,
      }),
    container: req.scope,
  })
}

/**
 * Throws if any of the paths a request filters by goes through an entity the
 * actor can't read.
 *
 * @param filterName - The name to report when it differs from the checked path.
 */
export async function validateFilterPaths({
  rbacFilter,
  entity,
  paths,
  filterName,
}: {
  rbacFilter: RBACFieldFilter
  entity: string
  paths: string[]
  filterName?: string
}): Promise<void> {
  const [notAllowedPath] = await rbacFilter.getNotAllowedFields({
    entity,
    parsedFields: { fields: new Set(paths), starFields: new Set() },
  })

  if (notAllowedPath) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Filter field ${filterName ?? notAllowedPath} is not valid`
    )
  }
}
