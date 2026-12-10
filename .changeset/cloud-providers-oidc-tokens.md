---
"@medusajs/search": patch
"@medusajs/payment": patch
"@medusajs/notification": patch
"@medusajs/audit": patch
"@medusajs/auth": patch
"@medusajs/utils": patch
---

feat(search,payment,notification,audit,auth,utils): Medusa Cloud providers send a Medusa OIDC token from `@medusajs/oidc` when they have an endpoint but no API key, the Cloud login sends it as a client assertion when it has no secret, and with a token configured, search and payments default to Medusa Cloud's hostnames
