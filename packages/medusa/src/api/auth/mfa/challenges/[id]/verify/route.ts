import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ConfigModule, IAuthModuleService } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { generateJwtTokenForAuthIdentity } from "../../../../utils/generate-jwt-token"
import { validateTokenIssuedAfterCredentialsUpdate } from "../../../../utils/validate-token-issued-after-credentials-update"
import { validateVerification } from "../../../../utils/validate-verification"
import { AuthMfaVerifyChallengeRequestType } from "../../../../validators"

/**
 * @since 2.15.3
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<AuthMfaVerifyChallengeRequestType>,
  res: MedusaResponse
) => {
  const { id } = req.params
  const { method, code } = req.validatedBody

  // Only the token issued by the login that created the challenge can
  // complete it, not another login of the same identity.
  if (req.auth_context.mfa_challenge_id !== id) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `MFA challenge with id "${id}" was not found`
    )
  }

  const authService = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
  const authIdentity = await authService.retrieveAuthIdentity(
    req.auth_context.auth_identity_id,
    { relations: ["provider_identities"] }
  )

  // Checked before the code, so a token from before a password update can't
  // use up the code.
  await validateTokenIssuedAfterCredentialsUpdate(authService, {
    authContext: req.auth_context,
    authIdentity,
    authProvider: req.auth_context.auth_provider,
  })

  if (req.auth_context.auth_provider) {
    const { requiresVerification, verification } = await validateVerification(
      req.scope,
      {
        actor_type: req.auth_context.actor_type,
        auth_provider: req.auth_context.auth_provider,
        auth_identity: authIdentity,
      }
    )

    if (requiresVerification && !verification?.verified_at) {
      throw new MedusaError(
        MedusaError.Types.UNAUTHORIZED,
        "Verification is required before completing the MFA challenge"
      )
    }
  }

  const challenge = await authService.verifyAuthMfaChallenge({
    id,
    method,
    code,
    // The challenge must belong to the identity that passed the first factor.
    auth_identity_id: req.auth_context.auth_identity_id,
  })

  if (!challenge.auth_identity_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "MFA challenge is missing an auth identity"
    )
  }

  if (
    challenge.auth_provider &&
    !authIdentity.provider_identities?.some(
      (identity) => identity.provider === challenge.auth_provider
    )
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Auth identity does not have a provider identity for "${challenge.auth_provider}"`
    )
  }

  const { http } = req.scope.resolve<ConfigModule>(
    ContainerRegistrationKeys.CONFIG_MODULE
  ).projectConfig

  // We don't do additinal checks here as initial authentication has to be done before doing the MFA challenge.
  const token = await generateJwtTokenForAuthIdentity(
    {
      authIdentity,
      actorType: req.auth_context.actor_type,
      authProvider:
        req.auth_context.auth_provider ?? challenge.auth_provider ?? undefined,
      container: req.scope,
      mfaEnabled: true,
      mfaChallengeCompletedAt: challenge.completed_at,
    },
    {
      secret: http.jwtSecret!,
      expiresIn: http.jwtExpiresIn,
      options: http.jwtOptions,
    }
  )

  return res.status(200).json({ token })
}
