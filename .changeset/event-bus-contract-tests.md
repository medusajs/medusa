---
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
"@medusajs/event-bus-local": patch
---

fix(event-bus-postgres,event-bus-redis,event-bus-local): apply the delay of grouped events on the Postgres event bus once their group is released, and document how the event bus providers differ, held by a shared contract test suite
