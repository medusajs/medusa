---
"@medusajs/query": patch
"@medusajs/utils": patch
---

fix(query,utils): carry cross-module join specs on the plan root instead of the `__internal` query arg, and stop accepting `__internal` from query args and ORM options
