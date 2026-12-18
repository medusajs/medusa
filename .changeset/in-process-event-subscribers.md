---
"@medusajs/types": patch
"@medusajs/utils": patch
"@medusajs/event-bus-local": patch
"@medusajs/event-bus-redis": patch
"@medusajs/caching": patch
---

feat(utils,event-bus-local,event-bus-redis,caching): run subscribers in-process on emit with the inProcess subscribe option, and use one for cache invalidation
