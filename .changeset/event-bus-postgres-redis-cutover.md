---
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
"@medusajs/medusa": patch
---

feat(event-bus-postgres,event-bus-redis,medusa): move the events queued in the Redis event bus to the Postgres one on the first db:migrate after switching
