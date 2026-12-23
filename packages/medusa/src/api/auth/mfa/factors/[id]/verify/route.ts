import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ConfigModule, IAuthModuleService } from "@medusajs/framework/types"
import {
  AuthEvents,
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { generateJwtTokenForAuthIdentity } from "../../../../utils/generate-jwt-token"
import { AuthMfaVerifyFactorRequestType } from "../../../../validators"

/**
 * @since 2.15.3
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<AuthMfaVerifyFactorRequestType>,
  res: MedusaResponse
) => {
  const { id } = req.params

  const authService = req.scope.resolve<IAuthModuleService>(Modules.AUTH)

  // Capture the previous status to emit the lifecycle event only on transition.
  const factor = await authService.retrieveAuthMfa({
    id,
    auth_identity_id: req.auth_context.auth_identity_id,
  })

  const verifiedFactor = await authService.verifyAuthMfa({
    id,
    auth_identity_id: req.auth_context.auth_identity_id,
    code: req.validatedBody.code,
  })

  if (factor.status === "enabled" || verifiedFactor.status !== "enabled") {
    return res.status(200).json({ mfa_factor: verifiedFactor })
  }

  const eventBus = req.scope.resolve(Modules.EVENT_BUS)

  await eventBus.emit({
    name: AuthEvents.MFA_ENABLED,
    data: {
      auth_identity_id: verifiedFactor.auth_identity_id,
      mfa_id: verifiedFactor.id,
      provider: verifiedFactor.provider,
    },
  })

  // The first set of recovery codes comes with enabling the factor, since
  // replacing them later needs a current code.
  const { codes } = await authService.generateAuthMfaRecoveryCodes({
    auth_identity_id: req.auth_context.auth_identity_id,
  })

  await eventBus.emit({
    name: AuthEvents.MFA_RECOVERY_CODES_GENERATED,
    data: {
      auth_identity_id: req.auth_context.auth_identity_id,
      count: codes.length,
    },
  })

  const { http } = req.scope.resolve<ConfigModule>(
    ContainerRegistrationKeys.CONFIG_MODULE
  ).projectConfig

  const authIdentity = await authService.retrieveAuthIdentity(
    req.auth_context.auth_identity_id,
    { relations: ["provider_identities"] }
  )

  // The caller's token or session predates MFA, so it's now rejected on routes
  // that require MFA. The code just verified counts as a completed challenge.
  const token = await generateJwtTokenForAuthIdentity(
    {
      authIdentity,
      actorType: req.auth_context.actor_type,
      authProvider: req.auth_context.auth_provider,
      container: req.scope,
      mfaEnabled: true,
      mfaChallengeCompletedAt: new Date(),
    },
    {
      secret: http.jwtSecret!,
      expiresIn: http.jwtExpiresIn,
      options: http.jwtOptions,
      // An actorless token (e.g. while email verification is pending) must
      // not be upgraded to one carrying the identity's actor.
      skipActorType: !req.auth_context.actor_id,
    }
  )

  return res
    .status(200)
    .json({ mfa_factor: verifiedFactor, recovery_codes: codes, token })
}
