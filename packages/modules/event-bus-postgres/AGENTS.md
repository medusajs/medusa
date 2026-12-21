# @medusajs/event-bus-postgres

Postgres Event Bus Module (`Modules.EVENT_BUS`, container key `"event_bus"`). An `IEventBusModuleService` that stores emitted events in the application's database, one row per event in `event_bus_message`, and delivers them at least once from worker and shared instances. It is meant to replace `@medusajs/event-bus-redis` without Redis, once grouped events are supported (see Gotchas).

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

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `deadLetterRetentionDays` (default 30), `jobOptions` (`{ attempts?, backoff? }` defaults for every emit).
- Emit options: `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`. `internal` and `groupedEventsTTL` are accepted and do nothing. Any other option (`delay`, `priority`, `jobId`, BullMQ options) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents` and `clearGroupedEvents` (no-ops, see Gotchas), and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })` (`limit` at most 500) and `retryDeadLetters(ids)`, typed by `IPostgresEventBusService` (`container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)`).
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the application's knex (`PG_CONNECTION`) as `eventBusPostgresConnection` and the config module as `eventBusPostgresConfig`. Throws without a database connection.
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. Its comments explain the columns, `available_at` in particular.
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers before the insert, as the Redis provider does, so a failed insert after they ran rejects the emit and a retried emit runs them again. It then drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on the pool from `ModulesSdkUtils.acquireDispatcherPool`. A claim leases a row for `subscriberTimeoutMs + 10s` plus the pool's acquire timeout, which no delivery outlives, so leases are never renewed. `deliveries` counts claims and `attempts` counts recorded failures; their gap is the leases that expired. Every write after the claim matches on `owner`. A successful delivery deletes its row and claims the next due one for its slot in one statement (`DELETE_AND_CLAIM_NEXT`), so a busy slot doesn't wait for the next poll; it claims nothing while stopping or while hung subscribers hold the slots.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- A periodic task deletes dead rows older than `deadLetterRetentionDays`, when the dispatcher starts and then hourly, using the `status = 'dead'` partial index.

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
- With the default `attempts: 1`, a failed delivery becomes a dead letter at once (the Redis provider drops it). Dead letters, with their payload and error text, are kept `deadLetterRetentionDays` (30).
- A subscriber that exceeds `subscriberTimeoutMs` fails its attempt but keeps running in the background, since it can't be cancelled. Until it returns its event holds one of the `concurrency` slots (one per event, however many of its subscribers hang). When such events hold every slot, the instance stops delivering and logs one error.
- Shutdown waits 10s for deliveries in progress, then hands back the rows still held, due at once and without counting the claim. Their subscribers may run again, and the deliveries still running skip their final write.
- An owner-guarded write that matches no row (the lease was lost) is logged as a warning: the row's subscribers may run again elsewhere.
- Backoff delays are capped at one day.
- A row whose lease expired 3 times (its worker died while delivering it) becomes dead on its next claim without running its subscribers, so a message that kills its worker can't loop.
- Wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`).
