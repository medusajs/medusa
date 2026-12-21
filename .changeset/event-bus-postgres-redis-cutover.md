---
"@medusajs/event-bus-postgres": patch
"@medusajs/event-bus-redis": patch
"@medusajs/medusa": patch
---

feat(event-bus-postgres,event-bus-redis,medusa): move the events queued in the Redis event bus to the Postgres one on the first db:migrate after switching

The move reads the queue from the Postgres event bus's new `moveRedisQueue` option, then `EVENTS_REDIS_URL`, `projectConfig.redisUrl` and `REDIS_URL`, and can be turned off with `moveRedisQueue: false` or `MEDUSA_SKIP_REDIS_EVENT_BUS_MOVE=true`. `moveRedisEventBusQueue` from `@medusajs/medusa/event-bus-postgres` runs it again with `medusa exec`.

Migration scripts now always run with `workerMode: "server"`, even when the project config sets another worker mode, so `db:migrate` no longer starts event, workflow or index dispatchers alongside them. `JobData.eventName` in `@medusajs/event-bus-redis` is now optional and deprecated: it was never stored.
