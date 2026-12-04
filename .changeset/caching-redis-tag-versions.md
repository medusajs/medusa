---
"@medusajs/caching-redis": patch
---

fix(caching-redis): invalidate tags with version tokens so Redis commands per cache operation no longer grow with the number of tags
