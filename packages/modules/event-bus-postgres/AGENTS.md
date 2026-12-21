# @medusajs/event-bus-postgres

Postgres Event Bus Module (`Modules.EVENT_BUS`, container key `"event_bus"`). An `IEventBusModuleService` that stores emitted events in the application's database, one row per event in `event_bus_message`, and delivers them at least once from worker and shared instances. It replaces `@medusajs/event-bus-redis` by config only, without Redis.

## Using this package

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/event-bus-postgres",
      options: {
        jobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
      },
    },
  ],
})
```

Then run `npx medusa db:migrate` to create the `event_bus_message` table.

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `deadLetterRetentionDays` (default 30), `jobOptions` (`{ attempts?, backoff?, delay?, priority? }` defaults for every emit).
- Emit options (`EventBusPostgresEmitOptions`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`.
  - `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`).
  - `delay` (ms, at most one year, lowered with a warning): sets `available_at`. A grouped event keeps it in `delay_ms` and waits from its release.
  - `priority` (1 to `EventPriority.LOWEST`, lower is claimed first): defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` with `internal: true`. An invalid priority or delay falls back to the default with a warning per event, as in the Redis provider.
  - `jobId`, `deduplication.id` (or deprecated `debounce.id`): stored as `dedup_id` (`job:<id>` / `dedup:<id>`, kept apart as in BullMQ; `jobId` wins). An emit is dropped while a pending row holds the same `dedup_id`.
  - `groupedEventsTTL` (seconds): when an unreleased group expires, at least 24 hours and at most one year. An expired group is no longer released.
  - Anything else (BullMQ options, `deduplication.ttl`/`extend`/`replace`) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents`, `clearGroupedEvents(id, { eventNames? })`, and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })` (`limit` at most 500) and `retryDeadLetters(ids)`, typed by `IPostgresEventBusService` (`container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)`).
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the application's knex (`PG_CONNECTION`) as `eventBusPostgresConnection` and the config module as `eventBusPostgresConfig`. Throws without a database connection.
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. Its comments explain the columns, `available_at` in particular. A partial unique index on pending rows' `dedup_id` enforces deduplication (`ON CONFLICT ... DO NOTHING`).
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers before the insert, as the Redis provider does, so a failed insert after they ran rejects the emit and a retried emit runs them again. It then drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. Row ids come from a monotonic ULID, so one process's rows sort in emit order. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it.
- Grouped events (`metadata.eventGroupId`) are inserted as `grouped` rows, which the claim never sees, unless nothing would see them at release (no queued or in-process subscriber, no interceptor). `releaseGroupedEvents` takes the group first, in one statement (`RELEASE_GROUP`) that deletes its rows and inserts again as pending, same ids, those with a queued subscriber, so dedup applies on insert. Only then do interceptors (`isGrouped: true`) and in-process subscribers run, on every row taken, so a group released twice runs them once. `clearGroupedEvents` deletes the group's rows, or only the named events.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on the pool from `ModulesSdkUtils.acquireDispatcherPool`. The claim orders by `priority, available_at, id`, which the claim index matches in full, and leases a row for `subscriberTimeoutMs + 10s` plus the pool's acquire timeout, which no delivery outlives, so leases are never renewed. `deliveries` counts claims and `attempts` counts recorded failures; their gap is the leases that expired. Every write after the claim matches on `owner`. A successful delivery deletes its row and claims the next due one for its slot in one statement (`DELETE_AND_CLAIM_NEXT`), so a busy slot doesn't wait for the next poll; it claims nothing while stopping or while hung subscribers hold the slots.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- Periodic tasks delete dead rows older than `deadLetterRetentionDays` and expired grouped rows, each through its own partial index on `available_at` and skipping rows another instance's purge holds, when the dispatcher starts and then hourly.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__, no database
yarn test:integration      # integration-tests/__tests__, needs Postgres (DB_HOST, DB_USERNAME, DB_PASSWORD)
yarn migration:create      # after changing the model; never edit migrations by hand
```

The integration suite uses `moduleIntegrationTestRunner`, which starts the app and so the module's dispatcher. Tests stop it in `beforeEach` (`medusaApp.onApplicationPrepareShutdown()`) and drive instances they construct on the same database.

## Gotchas

- Deduplication lasts only while the first row is pending (including while it is being delivered). Once it is delivered or dead, the same id is accepted again; windows that outlast the message are not supported. Grouped rows don't hold their id until released, and `retryDeadLetters` skips a dead letter whose id is pending again, including one that became pending while the retry ran (it runs once more on the unique violation).
- Unreleased groups are kept 24 hours by default, not the Redis provider's 10 minutes, so long-running workflows don't lose their events.
- A group is released in id order, which is emit order within a process. Ids from different instances follow their clocks.
- A grouped event's `delay` is stored in an integer column, so it is capped at about 24 days, with one warning. (DML has no bigint column.)
- Priority is strict, as in BullMQ: under steady load at a lower number, `internal` events (`EventPriority.LOWEST`) wait.
- Due rows behind many rows that aren't due yet at a lower priority number (delayed, backing off) cost the claim a longer index scan: about 4ms per claim for 200k such rows.
- Delivery is at least once: a subscriber can run more than once, for example after a crash.
- Subscribers need a stable `subscriberId` for partial retries to survive a restart: a generated id differs per process, so a retry on another process runs that subscriber again.
- With the default `attempts: 1`, a failed delivery becomes a dead letter at once (the Redis provider drops it). Dead letters, with their payload and error text, are kept `deadLetterRetentionDays` (30).
- A subscriber that exceeds `subscriberTimeoutMs` fails its attempt but keeps running in the background, since it can't be cancelled. Until it returns its event holds one of the `concurrency` slots (one per event, however many of its subscribers hang). When such events hold every slot, the instance stops delivering and logs one error.
- Shutdown waits 10s for deliveries in progress, then hands back the rows still held, due at once and without counting the claim. Their subscribers may run again, and the deliveries still running skip their final write.
- An owner-guarded write that matches no row (the lease was lost) is logged as a warning: the row's subscribers may run again elsewhere.
- Backoff delays are capped at one day.
- A row whose lease expired 3 times (its worker died while delivering it) becomes dead on its next claim without running its subscribers, so a message that kills its worker can't loop.
- Wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`).
