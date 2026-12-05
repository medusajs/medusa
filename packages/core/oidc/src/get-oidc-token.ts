import { readFile } from "fs/promises"

const TOKEN_EXCHANGE_GRANT = "urn:ietf:params:oauth:grant-type:token-exchange"
const JWT_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:jwt"
const DEFAULT_API_URL = "https://api.prod.medusajs.cloud"
// Not handed out this close to expiring, so it doesn't expire on the way
const EXPIRY_MARGIN_MS = 30 * 1000

export type GetOidcTokenOptions = {
  /** A Medusa OIDC token to use as is. Defaults to `MEDUSA_OIDC_TOKEN`. */
  token?: string
  /**
   * A file holding this workload's identity token, which is exchanged for a
   * Medusa OIDC token. Defaults to `MEDUSA_CLOUD_IDENTITY_TOKEN_FILE`.
   */
  identityTokenFile?: string
  /** Medusa Cloud's API. Defaults to `MEDUSA_CLOUD_API_URL`, then production. */
  apiUrl?: string
}

type Token = { value: string; refreshAt: number; expiresAt: number }
type CacheEntry = { token?: Token; refresh?: Promise<Token> }

const cache = new Map<string, CacheEntry>()

/**
 * A Medusa OIDC token naming this environment, for every Medusa Cloud service
 * it has on. In Medusa Cloud, exchanges the identity token Cloud gives the
 * workload, and reuses the result until half its lifetime has passed.
 * Elsewhere, returns the token in `MEDUSA_OIDC_TOKEN`, which the Medusa Cloud
 * CLI writes for local development.
 */
export async function getOidcToken(
  options: GetOidcTokenOptions = {}
): Promise<string> {
  const identityTokenFile =
    options.identityTokenFile ??
    (options.token ? undefined : process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE)
  if (identityTokenFile) {
    const apiUrl = (
      options.apiUrl ??
      process.env.MEDUSA_CLOUD_API_URL ??
      DEFAULT_API_URL
    ).replace(/\/+$/, "")
    return getExchangedToken(apiUrl, identityTokenFile)
  }

  const token = options.token ?? process.env.MEDUSA_OIDC_TOKEN
  if (token) {
    return checkNotExpired(token)
  }

  throw new Error(
    "No Medusa OIDC token: set MEDUSA_OIDC_TOKEN with the Medusa Cloud CLI, or run in Medusa Cloud, which sets MEDUSA_CLOUD_IDENTITY_TOKEN_FILE"
  )
}

/** Forgets the tokens kept so far, so the next call exchanges again. */
export function clearOidcTokens() {
  cache.clear()
}

async function getExchangedToken(apiUrl: string, identityTokenFile: string) {
  const key = `${apiUrl}\n${identityTokenFile}`
  let entry = cache.get(key)
  if (!entry) {
    entry = {}
    cache.set(key, entry)
  }
  const current = entry
  if (current.token && Date.now() < current.token.refreshAt) {
    return current.token.value
  }

  current.refresh ??= exchangeIdentityToken(apiUrl, identityTokenFile)
    .then((token) => (current.token = token))
    .finally(() => (current.refresh = undefined))
  try {
    return (await current.refresh).value
  } catch (error) {
    if (
      current.token &&
      Date.now() < current.token.expiresAt - EXPIRY_MARGIN_MS
    ) {
      return current.token.value
    }
    throw error
  }
}

async function exchangeIdentityToken(
  apiUrl: string,
  identityTokenFile: string
): Promise<Token> {
  // Read on every exchange: Medusa Cloud replaces the token before it expires
  const identityToken = (await readFile(identityTokenFile, "utf8")).trim()
  if (!identityToken) {
    throw new Error(`The identity token file ${identityTokenFile} is empty`)
  }

  const requestedAt = Date.now()
  const response = await fetch(`${apiUrl}/oidc/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: TOKEN_EXCHANGE_GRANT,
      subject_token: identityToken,
      subject_token_type: JWT_TOKEN_TYPE,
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
      `Medusa Cloud refused to exchange the identity token (${response.status}): ${reason}`
    )
  }

  const lifetimeMs = body.expires_in * 1000
  return {
    value: body.access_token,
    refreshAt: requestedAt + lifetimeMs / 2,
    expiresAt: requestedAt + lifetimeMs,
  }
}

/**
 * A local token isn't refreshed: once it expires, a new one is needed from
 * the Medusa Cloud CLI. Not verified here; the service that takes it does.
 */
function checkNotExpired(token: string) {
  const exp = readExpiry(token)
  if (exp !== undefined && exp * 1000 <= Date.now()) {
    throw new Error(
      `The Medusa OIDC token expired at ${new Date(exp * 1000).toISOString()}. Get a new one with the Medusa Cloud CLI.`
    )
  }
  return token
}

function readExpiry(token: string): number | undefined {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")
    )
    return typeof payload.exp === "number" ? payload.exp : undefined
  } catch {
    return undefined
  }
}
