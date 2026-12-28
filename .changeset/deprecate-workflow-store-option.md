---
"@medusajs/types": patch
"@medusajs/orchestration": patch
"@medusajs/workflow-engine": patch
"@medusajs/workflows-sdk": patch
"@medusajs/workflows": patch
"@medusajs/core-flows": patch
---

chore(types,orchestration,workflow-engine,workflows-sdk,workflows,core-flows): deprecate the `store` workflow option in favor of `durability`, and don't save executions with `store: false` because of `retentionTime`
