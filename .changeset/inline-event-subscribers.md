---
"@medusajs/types": patch
"@medusajs/utils": patch
"@medusajs/event-bus-local": patch
"@medusajs/event-bus-redis": patch
"@medusajs/caching": patch
---

feat(utils,event-bus-local,event-bus-redis,caching): run inline subscribers in-process on emit, and use one for cache invalidation
