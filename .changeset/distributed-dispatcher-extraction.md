---
"@medusajs/utils": patch
"@medusajs/framework": patch
"@medusajs/workflow-engine": patch
"@medusajs/workflows": patch
---

chore(utils,framework,workflow-engine,workflows): move the workflow engine's generic dispatch code (SQL client, dedicated pool, notifier, periodic tasks, claiming and polling) into `@medusajs/utils/distributed-dispatcher`
