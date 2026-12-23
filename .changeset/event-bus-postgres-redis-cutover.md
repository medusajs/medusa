---
"@medusajs/types": patch
"@medusajs/utils": patch
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
---

feat(types,utils,event-bus-postgres,event-bus-redis): move the events queued in the Redis event bus to the Postgres one on Medusa Cloud

`@medusajs/types` gets `IEventBusImportTarget`, an event bus that can store another one's queued events (`importMessages`), which the Postgres event bus implements, and `@medusajs/utils` its guard, `isEventBusImportTarget`. The Redis event bus gets a `moveQueuedEvents` option: registered under its own key next to the new event bus, it starts no worker and moves its queued events to the application's event bus every minute until 5 minutes pass without finding any, including those instances still on the Redis event bus add during a rolling deploy. On Medusa Cloud, `MEDUSA_CLOUD_EVENT_BUS` (`postgres` or `redis`) picks the event bus, and with `MEDUSA_CLOUD_MOVE_REDIS_EVENT_BUS_QUEUE=true`, `defineConfig` registers the move when `REDIS_URL` is set and the event bus is the Postgres one. The Postgres event bus can now be registered without a `key`. Self-hosted projects drain the old event bus before switching, or use `moveQueuedEvents`. The Redis event bus also exports `drainQueuedEvents` and `sweepQueuedEvents`. `JobData.eventName` in `@medusajs/event-bus-redis` is now optional and deprecated: it was never stored.
