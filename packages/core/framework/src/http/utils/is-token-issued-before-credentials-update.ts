import {
  AuthContext,
  IAuthModuleService,
  ProviderIdentityDTO,
} from "@medusajs/types"

/**
 * Whether a token or session was issued before the credentials of its provider identity,
 * such as its password, were last updated. A password reset invalidates earlier tokens and sessions.
 */
export async function isTokenIssuedBeforeCredentialsUpdate(
  authService: IAuthModuleService,
  {
    authContext,
    authProvider,
    providerIdentity,
  }: {
    authContext: Pick<AuthContext, "iat">
    authProvider?: string
    providerIdentity?: ProviderIdentityDTO
  }
): Promise<boolean> {
  if (!authProvider || !providerIdentity) {
    return false
  }

  const credentialsUpdatedAt = await authService.getCredentialsUpdatedAt(
    authProvider,
    providerIdentity
  )

  if (!credentialsUpdatedAt) {
    return false
  }

  const updatedAtSeconds = Math.floor(
    new Date(credentialsUpdatedAt).getTime() / 1000
  )

  return (
    typeof authContext.iat !== "number" || authContext.iat < updatedAtSeconds
  )
}
