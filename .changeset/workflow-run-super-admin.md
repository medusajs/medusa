---
"@medusajs/medusa": patch
"@medusajs/types": patch
"@medusajs/rbac": patch
---

fix(medusa,types,rbac): require `*:*` to run a workflow from the admin API, return `*:*` from `GET /rbac/me/permissions` to its holders, and remove the unused `workflow_execution:create` policy
