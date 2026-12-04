# @medusajs/oidc

Gets Medusa OIDC tokens for code running in Medusa Cloud. A token names the environment it was issued to and one audience, such as a Medusa Cloud service, which checks it against Medusa Cloud's published keys instead of a long-lived key.

## Using this package

```ts
import { canGetOidcToken, getOidcToken } from "@medusajs/oidc"

if (canGetOidcToken()) {
  const token = await getOidcToken({ audience: "https://search.example.com" })
  // send it as `Authorization: Bearer ${token}`
}
```

- `canGetOidcToken()` is `true` when Medusa Cloud set `MEDUSA_CLOUD_OIDC_TOKEN_ENDPOINT`, `MEDUSA_CLOUD_IDENTITY_TOKEN_FILE` and `MEDUSA_CLOUD_ENVIRONMENT_ID`. Elsewhere, keep using the configured key.
- `getOidcToken({ audience })` exchanges the identity token in the file for a Medusa OIDC token (RFC 8693 token exchange) and keeps it per audience until a minute before it expires. Call it before each request instead of storing the token. Calls for the same audience share one exchange.
- A refused exchange throws an `Error` with Medusa Cloud's `error_description`.

## Development

```bash
yarn build
yarn test
```

- Tests in `src/__tests__/` mock `fetch` and write the identity token to a temporary file.

## Gotchas

- The identity token file is read on every exchange: Medusa Cloud replaces the token in it before it expires.
- Tokens are kept in memory per process; `clearOidcTokens()` forgets them (tests use it).
