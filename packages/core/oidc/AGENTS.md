# @medusajs/oidc

Gets Medusa OIDC tokens. A token names the environment it was issued to and works for every Medusa Cloud service the environment has on; the service checks it against Medusa Cloud's published keys instead of a long-lived key.

## Using this package

```ts
import { getOidcToken } from "@medusajs/oidc"

const token = await getOidcToken()
// send it as `Authorization: Bearer ${token}`
```

- `getOidcToken(options?)` takes `token`, `identityTokenFile` and `apiUrl`, which default to `MEDUSA_OIDC_TOKEN`, `MEDUSA_CLOUD_IDENTITY_TOKEN_FILE` and `MEDUSA_CLOUD_API_URL` (then `https://api.prod.medusajs.cloud`). Call it before each request instead of storing the token.
- In Medusa Cloud, which sets `MEDUSA_CLOUD_IDENTITY_TOKEN_FILE`, it exchanges the identity token at `{apiUrl}/oidc/token` (RFC 8693 token exchange) and keeps the result per API and file until half its lifetime has passed. Calls at the same time share one exchange. If a refresh fails, it keeps returning the old token until 30 seconds before it expires. A refused exchange throws an `Error` with Medusa Cloud's `error_description`.
- Locally, it returns `MEDUSA_OIDC_TOKEN`, which the Medusa Cloud CLI writes, and throws once its `exp` has passed: local tokens aren't refreshed.
- The identity token file wins over `MEDUSA_OIDC_TOKEN`; a `token` passed wins over the file from the environment.

## Development

```bash
yarn build
yarn test
```

- Tests in `src/__tests__/` mock `fetch` and write the identity token to a temporary file.

## Gotchas

- The identity token file is read on every exchange: Medusa Cloud replaces the token in it before it expires.
- Tokens are kept in memory per process; `clearOidcTokens()` forgets them (tests use it).
