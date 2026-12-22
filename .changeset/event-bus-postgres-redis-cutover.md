---
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
"@medusajs/cloud": patch
---

feat(event-bus-postgres,event-bus-redis,cloud): move the events queued in the Redis event bus to the Postgres one on Medusa Cloud

The Postgres event bus can import events queued elsewhere (`importMessages`, `deleteImportedMessages`). The Redis event bus exports `drainQueuedEvents` and `sweepQueuedEvents`, which move its queue there. On Medusa Cloud, once a project runs the Postgres event bus, the `@medusajs/cloud` plugin sweeps the Redis event bus's queue into it every minute until it stays empty for 30 minutes, including the events instances still on the Redis event bus add during a rolling deploy. Self-hosted projects drain the old event bus before switching. `JobData.eventName` in `@medusajs/event-bus-redis` is now optional and deprecated: it was never stored.
