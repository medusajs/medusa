---
"@medusajs/utils": patch
"@medusajs/workflows-sdk": patch
"@medusajs/workflow-engine-inmemory": patch
"@medusajs/workflow-engine-redis": patch
---

fix(workflows-sdk): throw an Error instance when a workflow fails

`JSON.stringify` on a caught workflow error no longer includes `message` and `stack`. Read `error.message` and `error.stack` directly instead.
