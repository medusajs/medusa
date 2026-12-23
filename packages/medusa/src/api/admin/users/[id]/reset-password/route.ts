import { generateResetPasswordTokenWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

/**
 * @since 2.20.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminUserResetPasswordTokenResponse>
) => {
  const { id } = req.params
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const [
    {
      data: [user],
    },
    { data: authIdentities },
  ] = await Promise.all([
    query.graph({
      entity: "user",
      fields: ["id"],
      filters: {
        id,
      },
    }),
    query.graph({
      entity: "auth_identity",
      fields: ["provider_identities.provider", "provider_identities.entity_id"],
      filters: {
        app_metadata: {
          user_id: id,
        },
      },
    }),
  ])

  if (!user) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `User with id: ${id} was not found`
    )
  }

  const providerIdentity = authIdentities
    .flatMap((authIdentity) => authIdentity.provider_identities ?? [])
    .find((providerIdentity) => providerIdentity?.provider === "emailpass")

  if (!providerIdentity) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `User with id: ${id} has no emailpass login`
    )
  }

  const { http } = req.scope.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  ).projectConfig

  const { result: token } = await generateResetPasswordTokenWorkflow(
    req.scope
  ).run({
    input: {
      entityId: providerIdentity.entity_id,
      actorType: "user",
      actor_id: id,
      granting_actor_id: req.auth_context.actor_id,
      granting_actor: req.auth_context.actor_type,
      granting_scope: req.rbac_context?.scope,
      provider: "emailpass",
      secret: http.jwtSecret!,
      jwtOptions: http.jwtOptions,
    },
  })

  res.status(200).json({ token })
}
