---
"@medusajs/oidc": patch
---

feat(oidc): add @medusajs/oidc to get Medusa OIDC tokens. `getMedusaOidcToken()` reads the token Medusa Cloud keeps in `MEDUSA_OIDC_TOKEN_FILE`, else `MEDUSA_OIDC_TOKEN`, else asks the Medusa Cloud CLI for one
