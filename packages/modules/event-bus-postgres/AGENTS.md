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

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `jobOptions` (`{ attempts?, backoff?, delay?, priority? }` defaults for every emit).
- Emit options (`EventBusPostgresEmitOptions`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`.
  - `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`).
  - `delay` (ms): sets `available_at`. Ignored, with a warning, for grouped events.
  - `priority` (1 to `EventPriority.LOWEST`, lower is claimed first): defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` with `internal: true`. An invalid priority or delay falls back to the default with a warning per event, as in the Redis provider.
  - `jobId`, `deduplication.id` (or deprecated `debounce.id`): stored as `dedup_id` (`job:<id>` / `dedup:<id>`, kept apart as in BullMQ; `jobId` wins). An emit is dropped while a pending row holds the same `dedup_id`.
  - `groupedEventsTTL` (seconds): how long an unreleased group is kept, at least 24 hours.
  - Anything else (BullMQ options, `deduplication.ttl`/`extend`/`replace`) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents`, `clearGroupedEvents(id, { eventNames? })`, and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })` and `retryDeadLetters(ids)`.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the application's knex (`PG_CONNECTION`) as `eventBusPostgresConnection` and the config module as `eventBusPostgresConfig`. Throws without a database connection.
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. `status` is `pending`, `dead` or `grouped`. `available_at` is the one time column: when a pending row is due, the lease end while `owner` holds it, when a dead row died, and when a grouped row expires. A partial unique index on `dedup_id` where `status = 'pending'` enforces deduplication (`ON CONFLICT ... DO NOTHING` on insert).
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers, drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. Row ids come from a monotonic ULID, so one process's rows sort in emit order. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it, waiting up to 10s for deliveries in progress.
- Grouped events (`metadata.eventGroupId`) are inserted as `grouped` rows, which the claim never sees; interceptors and in-process subscribers don't run yet. `releaseGroupedEvents` reads the group in id order, runs interceptors (`isGrouped: true`) and in-process subscribers, then in one statement (`RELEASE_GROUP`) makes pending the rows with a queued subscriber whose `dedup_id` isn't already pending, and deletes the rest. `clearGroupedEvents` deletes the group's rows, or only the named events.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on a dedicated pool from `createDispatcherPool` (shared per process and database under the `event_bus` channel). A claim (`claimSql`, `FOR UPDATE SKIP LOCKED`) sets `owner` and `available_at = now() + subscriberTimeoutMs + 10s` and increments `deliveries`. Then it runs the subscribers missing from `completed_subscriber_ids`, and deletes the row or records the failure: `attempts + 1`, the completed ids, and either the backoff or `status = 'dead'` once `attempts >= max_attempts`. Every write after the claim is guarded by `owner`.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- Periodic tasks delete dead rows older than 30 days and expired grouped rows, when the dispatcher starts and then hourly.
- The claim orders by `priority, available_at, id`.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__, no database
yarn test:integration      # integration-tests/__tests__, needs Postgres (DB_HOST, DB_USERNAME, DB_PASSWORD)
yarn migration:create      # after changing the model; never edit migrations by hand
```

The integration suite uses `moduleIntegrationTestRunner`, which starts the app and so the module's dispatcher. Tests stop it in `beforeEach` (`medusaApp.onApplicationPrepareShutdown()`) and drive instances they construct on the same database.

## Gotchas

- Deduplication lasts only while the first row is pending (including while it is being delivered). Once it is delivered or dead, the same id is accepted again; windows that outlast the message are not supported. Grouped rows don't hold their id until released, and `retryDeadLetters` skips a dead letter whose id is pending again.
- Unreleased groups are kept 24 hours by default, not the Redis provider's 10 minutes, so long-running workflows don't lose their events.
- Delivery is at least once: a subscriber can run more than once, for example after a crash.
- Subscribers need a stable `subscriberId` for partial retries to survive a restart: a generated id differs per process, so a retry on another process runs that subscriber again.
- With the default `attempts: 1`, a failed delivery becomes a dead letter at once (the Redis provider drops it). Dead letters are kept 30 days.
- A subscriber that exceeds `subscriberTimeoutMs` fails its attempt but keeps running in the background: it can't be cancelled.
- A row whose lease expired 3 times (its worker died while delivering it) becomes dead on its next claim without running its subscribers, so a message that kills its worker can't loop.
- Wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`).
- Rows are deleted by id and owner, so a dispatcher that lost its lease (for example, the event loop stalled past `subscriberTimeoutMs + 10s`) can't overwrite the new owner's result; its subscribers have still run twice.
