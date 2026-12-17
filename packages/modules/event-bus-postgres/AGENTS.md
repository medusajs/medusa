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

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `jobOptions` (`{ attempts?, backoff? }` defaults for every emit).
- Emit options: `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`. `internal` and `groupedEventsTTL` are accepted and do nothing. Any other option (`delay`, `priority`, `jobId`, BullMQ options) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents` and `clearGroupedEvents` (no-ops, see Gotchas), and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })` and `retryDeadLetters(ids)`.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the application's knex (`PG_CONNECTION`) as `eventBusPostgresConnection` and the config module as `eventBusPostgresConfig`. Throws without a database connection.
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. `available_at` is the one time column: when a pending row is due, the lease end while `owner` holds it, and when a dead row died.
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers, drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it, waiting up to 10s for deliveries in progress.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on the dispatcher pool from `ModulesSdkUtils.acquireDispatcherPool`, shared with the other dispatchers of the process on the same database. A claim (`claimSql`, `FOR UPDATE SKIP LOCKED`) sets `owner` and `available_at = now() + subscriberTimeoutMs + 10s` and increments `deliveries`. Then it runs the subscribers missing from `completed_subscriber_ids`, and deletes the row or records the failure: `attempts + 1`, the completed ids, and either the backoff or `status = 'dead'` once `attempts >= max_attempts`. Every write after the claim is guarded by `owner`.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- A periodic task deletes dead rows older than 30 days, when the dispatcher starts and then hourly.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__, no database
yarn test:integration      # integration-tests/__tests__, needs Postgres (DB_HOST, DB_USERNAME, DB_PASSWORD)
yarn migration:create      # after changing the model; never edit migrations by hand
```

The integration suite uses `moduleIntegrationTestRunner`, which starts the app and so the module's dispatcher. Tests stop it in `beforeEach` (`medusaApp.onApplicationPrepareShutdown()`) and drive instances they construct on the same database.

## Gotchas

- Grouped events are not supported yet: `emit` throws `NOT_ALLOWED` for a message with `metadata.eventGroupId`, and `releaseGroupedEvents`/`clearGroupedEvents` do nothing. `delay`, priority and deduplication are not supported yet either.
- Delivery is at least once: a subscriber can run more than once, for example after a crash.
- Subscribers need a stable `subscriberId` for partial retries to survive a restart: a generated id differs per process, so a retry on another process runs that subscriber again.
- With the default `attempts: 1`, a failed delivery becomes a dead letter at once (the Redis provider drops it). Dead letters are kept 30 days.
- A subscriber that exceeds `subscriberTimeoutMs` fails its attempt but keeps running in the background: it can't be cancelled.
- A row whose lease expired 3 times (its worker died while delivering it) becomes dead on its next claim without running its subscribers, so a message that kills its worker can't loop.
- Wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`).
- Rows are deleted by id and owner, so a dispatcher that lost its lease (for example, the event loop stalled past `subscriberTimeoutMs + 10s`) can't overwrite the new owner's result; its subscribers have still run twice.
