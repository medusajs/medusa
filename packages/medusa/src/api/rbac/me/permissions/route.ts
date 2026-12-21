import {
  grantedKeys,
  RBAC_CACHE_TTL,
  resolvePermissions,
  toPermissionSet,
} from "@medusajs/framework"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
  resolveRoles,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  defineFileConfig,
  Modules,
  permissionKey,
  RBAC_CACHE_TAGS,
  WILDCARD,
} from "@medusajs/framework/utils"

/**
 * Returns the authenticated actor's effective permission set as a flat array
 * of `resource:operation` strings, with wildcards already expanded.
 *
 * The "universe" of meaningful permissions is the set of distinct
 * `(resource, operation)` rows currently in `rbac_policy`. It covers both the
 * core policies seeded by the RBAC module's loader and policies created at
 * runtime by admins or plugins.
 *
 * Partial wildcard tuples (`*:read`, `product:*`) are excluded — they're
 * grants, not permissions. `*:*` is the exception: it is returned when the
 * actor holds the super admin grant, so clients can guard operations that
 * only `*:*` allows.
 *
 * Clients can rely on literal set membership.
 *
 * The response also carries the actor's directly assigned roles, and the
 * names of the roles the actor "covers" — roles whose expanded grant set is a
 * subset of the actor's expanded grant set. Coverage is the useful semantic
 * for role-based UI guards: a super admin (`*:*`) covers every role without
 * being assigned any. Assigned roles are always covered.
 *
 * @since 2.22.3
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<
    undefined,
    { scope?: string; scope_id?: string }
  >,
  res: MedusaResponse<HttpTypes.AdminRbacMePermissionsResponse>
) => {
  const { actor_id, actor_type } = req.auth_context

  if (!actor_id || !actor_type) {
    res.status(200).json({ permissions: [], roles: [], covered_roles: [] })
    return
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { scope: providedScope, scope_id: providedScopeId } = req.validatedQuery
  const scope =
    providedScope && providedScopeId
      ? { type: providedScope, id: providedScopeId }
      : req.rbac_context?.scope

  // Build the universe from the persisted policies.
  const universe: Array<{ resource: string; operation: string }> = []
  const seen = new Set<string>()

  const consider = (resource?: string, operation?: string) => {
    if (
      !resource ||
      !operation ||
      resource === WILDCARD ||
      operation === WILDCARD
    ) {
      return
    }
    const key = permissionKey(resource, operation)
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    universe.push({ resource, operation })
  }

  const { data: persistedPolicies } = await query.graph(
    {
      entity: "rbac_policy",
      fields: ["resource", "operation", "id"],
    },
    {
      cache: {
        enable: true,
        ttl: RBAC_CACHE_TTL,
        tags: [RBAC_CACHE_TAGS.POLICY_LIST],
        computeAutomaticTags: true,
      },
    }
  )

  for (const policy of persistedPolicies ?? []) {
    consider(policy?.resource, policy?.operation)
  }

  // Routes guarded by `*:*` are satisfied only by a literal `*:*` grant, so
  // it is part of the universe. This also means only `*:*` holders cover the
  // super admin role.
  universe.push({ resource: WILDCARD, operation: WILDCARD })

  const roleIds = await resolveRoles({
    authContext: { actor_id, actor_type },
    container: req.scope,
    scope,
  })

  const granted = await resolvePermissions({
    roles: roleIds,
    universe,
    container: req.scope,
  })

  let roles: Array<{ id: string; name: string }> = []
  if (roleIds.length) {
    const { data: roleRows } = await query.graph(
      {
        entity: "rbac_role",
        fields: ["id", "name"],
        filters: { id: roleIds },
      },
      { cache: { enable: true } }
    )

    roles = (roleRows ?? [])
      .map((role) => ({ id: role.id, name: role.name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  // Covered roles: every role whose expanded grant set is a subset of the
  // actor's expanded grant set. Expanding both sides against the same
  // universe makes wildcards on either side comparable literally.
  //
  // The roles' policies are reached through `rbac_role_policy`, whose events
  // only clear its own tags, so the entry is tagged with them explicitly.
  const { data: allRoles } = await query.graph(
    {
      entity: "rbac_role",
      fields: ["id", "name", "policies.*"],
    },
    {
      cache: {
        enable: true,
        ttl: RBAC_CACHE_TTL,
        tags: [
          RBAC_CACHE_TAGS.ROLE_LIST,
          RBAC_CACHE_TAGS.ROLE_POLICY_LIST,
          RBAC_CACHE_TAGS.POLICY_LIST,
        ],
      },
    }
  )

  const coveredRoles = (allRoles ?? [])
    .filter((role) => {
      const roleGrants = grantedKeys(
        toPermissionSet((role.policies ?? []).filter(Boolean)),
        universe
      )

      return (
        roleGrants.size > 0 &&
        Array.from(roleGrants).every((permission) => granted.has(permission))
      )
    })
    .map((role) => role.name as string)
    .sort()

  res.status(200).json({
    permissions: Array.from(granted).sort(),
    roles,
    covered_roles: coveredRoles,
  })
}

defineFileConfig({
  isDisabled: () => !MedusaModule.isInstalled(Modules.RBAC),
})
