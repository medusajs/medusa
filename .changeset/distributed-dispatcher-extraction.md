---
"@medusajs/utils": patch
"@medusajs/framework": patch
"@medusajs/workflow-engine": patch
"@medusajs/workflows": patch
---

chore(utils,framework,workflow-engine,workflows): move the workflow engine's generic dispatch code (SQL client, notifiers, periodic tasks, claiming and polling) into `@medusajs/utils/distributed-dispatcher`, and its dedicated Postgres pool into `ModulesSdkUtils`, shared per database and Redis URL in a process
