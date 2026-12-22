---
"@medusajs/types": patch
"@medusajs/utils": patch
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
---

feat(types,utils,event-bus-postgres,event-bus-redis): move the events queued in the Redis event bus to the Postgres one on Medusa Cloud

`IEventBusModuleService` gets the optional `importMessages` and `deleteImportedMessages`, which the Postgres event bus implements. The Redis event bus gets a `moveQueuedEvents` option: registered under its own key next to the new event bus, it starts no worker and moves its queued events to the application's event bus every minute until none were found for 30 minutes, including those instances still on the Redis event bus add during a rolling deploy. On Medusa Cloud, `defineConfig` registers it when `REDIS_URL` is set and the event bus is the Postgres one. The Postgres event bus can now be registered without a `key`. Self-hosted projects drain the old event bus before switching, or use `moveQueuedEvents`. The Redis event bus also exports `drainQueuedEvents` and `sweepQueuedEvents`. `JobData.eventName` in `@medusajs/event-bus-redis` is now optional and deprecated: it was never stored.
