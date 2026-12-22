---
"@medusajs/event-bus-postgres": patch
"@medusajs/utils": patch
"@medusajs/types": patch
"@medusajs/workflows": patch
"@medusajs/test-utils": patch
---

feat(event-bus-postgres,utils,types,workflows,test-utils): add idle mode, Redis wake-ups, a separate-database mode and metrics to the Postgres event bus, sharing the dispatcher pool and Redis notifier with the workflow engine, and mark generated subscriber ids on their descriptors
