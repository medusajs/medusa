import { readFile } from "fs/promises"

const TOKEN_EXCHANGE_GRANT = "urn:ietf:params:oauth:grant-type:token-exchange"
const JWT_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:jwt"
// A token this close to expiring is exchanged again
const REFRESH_MARGIN_MS = 60 * 1000

type Token = { value: string; expiresAt: number }

const tokens = new Map<string, Promise<Token>>()

const settings = () => ({
  tokenEndpoint: process.env.MEDUSA_CLOUD_OIDC_TOKEN_ENDPOINT,
  identityTokenFile: process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE,
  environmentId: process.env.MEDUSA_CLOUD_ENVIRONMENT_ID,
})

/**
 * Whether this environment can get Medusa OIDC tokens: Medusa Cloud gave it an
 * identity token file, the token endpoint and its environment's ID.
 */
export function canGetOidcToken(): boolean {
  const { tokenEndpoint, identityTokenFile, environmentId } = settings()
  return !!tokenEndpoint && !!identityTokenFile && !!environmentId
}

/**
 * A Medusa OIDC token naming this environment, for the one `audience` that
 * will check it. Exchanges the environment's identity token at Medusa Cloud's
 * token endpoint and reuses the token until shortly before it expires.
 */
export async function getOidcToken({
  audience,
}: {
  audience: string
}): Promise<string> {
  const cached = tokens.get(audience)
  if (cached) {
    const token = await cached.catch(() => undefined)
    if (token && !needsRefresh(token)) {
      return token.value
    }
    if (tokens.get(audience) !== cached) {
      return getOidcToken({ audience })
    }
  }

  const exchange = exchangeIdentityToken(audience)
  tokens.set(audience, exchange)
  try {
    return (await exchange).value
  } catch (error) {
    if (tokens.get(audience) === exchange) {
      tokens.delete(audience)
    }
    throw error
  }
}

/** Forgets the tokens kept so far, so the next call exchanges again. */
export function clearOidcTokens() {
  tokens.clear()
}

function needsRefresh(token: Token) {
  return token.expiresAt - Date.now() <= REFRESH_MARGIN_MS
}

async function exchangeIdentityToken(audience: string): Promise<Token> {
  const { tokenEndpoint, identityTokenFile, environmentId } = settings()
  if (!tokenEndpoint || !identityTokenFile || !environmentId) {
    throw new Error(
      "Medusa OIDC tokens need MEDUSA_CLOUD_OIDC_TOKEN_ENDPOINT, MEDUSA_CLOUD_IDENTITY_TOKEN_FILE and MEDUSA_CLOUD_ENVIRONMENT_ID"
    )
  }

  // Read on every exchange: the identity token in it is replaced before it expires
  const identityToken = (await readFile(identityTokenFile, "utf8")).trim()

  const requestedAt = Date.now()
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: TOKEN_EXCHANGE_GRANT,
      subject_token: identityToken,
      subject_token_type: JWT_TOKEN_TYPE,
      audience,
      environment_id: environmentId,
    }),
  })

  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    error?: string
    error_description?: string
  }
  if (!response.ok || !body.access_token || !body.expires_in) {
    const reason = body.error_description ?? body.error ?? response.statusText
    throw new Error(
      `Medusa Cloud refused a Medusa OIDC token for ${audience} (${response.status}): ${reason}`
    )
  }

  return {
    value: body.access_token,
    expiresAt: requestedAt + body.expires_in * 1000,
  }
}
