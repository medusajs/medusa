# @medusajs/oidc

Gets Medusa OIDC tokens. A token names the environment it was issued to and works for every Medusa Cloud service the environment has on; the service checks it against Medusa Cloud's published keys instead of a long-lived key.

## Using this package

```ts
import { getMedusaOidcToken } from "@medusajs/oidc"

const token = await getMedusaOidcToken()
// send it as `Authorization: Bearer ${token}`
```

- Call `getMedusaOidcToken()` before each request instead of storing the token. It takes no options and looks, in order, at:
  1. the file in `MEDUSA_OIDC_TOKEN_FILE`, read on every call. Medusa Cloud sets it and keeps the token in it fresh, so the package never refreshes it;
  2. `MEDUSA_OIDC_TOKEN`;
  3. if neither is set, or that token has expired, the Medusa Cloud CLI: it runs `mcloud agent-env token --json` (for the environment `mcloud agent-env create` saved in `.medusa/project.json`), expects `{ "token": "..." }`, and keeps the token in `MEDUSA_OIDC_TOKEN`. Calls at the same time share one CLI run.
- It throws for an unreadable or empty file, an expired token in the file, a CLI that isn't installed or fails (with the `error.message` that `--json` prints to stdout, else its stderr), or CLI output that isn't a valid token. A token counts as expired 30 seconds before its `exp`.
- The package doesn't exchange tokens and doesn't know Medusa Cloud's API: Medusa Cloud and the CLI do that.

## Development

```bash
yarn build
yarn test
```

- Tests in `src/__tests__/` write the token file to a temporary folder and mock `child_process.execFile`, so no real `mcloud` runs.
