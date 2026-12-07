---
"@medusajs/search": patch
"@medusajs/payment": patch
"@medusajs/notification": patch
"@medusajs/audit": patch
"@medusajs/utils": patch
---

feat(search,payment,notification,audit,utils): Medusa Cloud providers send a Medusa OIDC token from `@medusajs/oidc` when they have an endpoint but no API key, and with a token configured, search and payments default to Medusa Cloud's hostnames
