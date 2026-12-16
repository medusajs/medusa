---
"@medusajs/orchestration": patch
"@medusajs/workflow-engine-inmemory": patch
"@medusajs/workflow-engine-redis": patch
"@medusajs/workflows-sdk": patch
"@medusajs/utils": patch
"@medusajs/modules-sdk": patch
"@medusajs/framework": patch
"@medusajs/medusa": patch
"@medusajs/dashboard": patch
---

feat: keep the in-memory and Redis workflow engine modules as the default, and run workflows on the workflows module behind the `workflow_engine_v2` feature flag
