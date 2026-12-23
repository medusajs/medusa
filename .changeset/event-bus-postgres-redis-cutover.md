---
"@medusajs/utils": patch
"@medusajs/event-bus-redis": patch
---

feat(utils,event-bus-redis): drain the Redis event bus's queue after switching to the Postgres one, and pick the event bus on Medusa Cloud

The Redis event bus gets a `drainOnly` option: registered under its own key next to another event bus, its worker delivers the events left in its queue with that event bus's subscribers, for 10 minutes after each start by default (`durationMs`), logging how many are left every minute. On Medusa Cloud, `MEDUSA_CLOUD_EVENT_BUS` (`postgres` or `redis`) picks the event bus, and with `MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE=redis`, `defineConfig` registers the Redis event bus in drain mode while `REDIS_URL` is set. The Postgres event bus can now be registered without a `key`.
