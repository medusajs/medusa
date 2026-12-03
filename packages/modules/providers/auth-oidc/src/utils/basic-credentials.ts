// Characters that a provider which decodes the credentials (RFC 6749 section 2.3.1)
// reads differently when they're sent raw: "%" starts an escape, "+" means a space.
// A ":" in the client ID also breaks the Basic `id:secret` split.
const AMBIGUOUS_SECRET_CHARS = /[%+]|[^\x20-\x7e]/
const AMBIGUOUS_CLIENT_ID_CHARS = /[%+:]|[^\x20-\x7e]/

/**
 * Whether the client credentials must be form-urlencoded to survive HTTP Basic
 * authentication. Only then do providers that decode them (Keycloak, Spring) and
 * providers that don't (Google, Okta) need different headers.
 */
export function basicCredentialsNeedEncoding(
  clientId: string,
  clientSecret: string
): boolean {
  return (
    AMBIGUOUS_CLIENT_ID_CHARS.test(clientId) ||
    AMBIGUOUS_SECRET_CHARS.test(clientSecret)
  )
}

/**
 * Builds the `Authorization` header value for `client_secret_basic`.
 *
 * Credentials made of characters that decode to themselves are sent raw, which
 * works whether or not the provider decodes them. Anything else is
 * form-urlencoded as RFC 6749 section 2.3.1 requires, the only form a compliant
 * provider can read.
 */
export function buildBasicAuthorization(
  clientId: string,
  clientSecret: string
): string {
  const [id, secret] = basicCredentialsNeedEncoding(clientId, clientSecret)
    ? [encodeURIComponent(clientId), encodeURIComponent(clientSecret)]
    : [clientId, clientSecret]

  return `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`
}
