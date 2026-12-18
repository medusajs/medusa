# @medusajs/event-bus-postgres

Postgres Event Bus Module (`Modules.EVENT_BUS`, container key `"event_bus"`). An `IEventBusModuleService` that stores emitted events in the application's database (or one of its own), one row per event in `event_bus_message`, and delivers them at least once from worker and shared instances. It replaces `@medusajs/event-bus-redis` by config only, without Redis.

## Using this package

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/event-bus-postgres",
      options: {
        jobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        },
      },
    },
  ],
})
```

Then run `npx medusa db:migrate` to create the `event_bus_message` table.

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `jobOptions` (`{ attempts?, backoff?, delay?, priority? }` defaults for every emit), `idlePollIntervalMs` (turns on idle mode and replaces `pollIntervalMs`), `notifier` (`{ type: "redis", url }`, required explicitly; any other value throws), `database` (the modules SDK's per-module database option).
- Metrics (OpenTelemetry, meter `@medusajs/event-bus-postgres`, `src/services/metrics.ts`): `event_bus.deliveries` (counter: `event_name`, `subscriber_id`, `outcome`), `event_bus.delivery.duration` (histogram, ms), `event_bus.dead_letters` (counter: `event_name`), `event_bus.queue.depth` (gauge: `event_name`, `status`) and `event_bus.queue.lag` (gauge, ms: age of the oldest due pending row per event). No-ops unless the app registers a meter provider (`registerOtel({ metricReaders })`).
- Emit options (`EventBusPostgresEmitOptions`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`.
  - `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`).
  - `delay` (ms): sets `available_at`. A grouped event keeps it in `delay_ms`, and its release sets `available_at` that far from then.
  - `priority` (1 to `EventPriority.LOWEST`, lower is claimed first): defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` with `internal: true`. An invalid priority or delay falls back to the default with a warning per event, as in the Redis provider.
  - `jobId`, `deduplication.id` (or deprecated `debounce.id`): stored as `dedup_id` (`job:<id>` / `dedup:<id>`, kept apart as in BullMQ; `jobId` wins). An emit is dropped while a pending or waiting row holds the same `dedup_id`.
  - `groupedEventsTTL` (seconds): how long an unreleased group is kept, at least 24 hours.
  - `orderingKey` (`EventBusEmitOptions` in `@medusajs/types`): events of a key are delivered one at a time, in the order the bus received them. Not a `jobOptions` default. A value that isn't a non-empty string is ignored with a warning per event.
  - Anything else (BullMQ options, `deduplication.ttl`/`extend`/`replace`) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents`, `clearGroupedEvents(id, { eventNames? })`, and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })`, `retryDeadLetters(ids)` and `importMessages(messages: ImportedEventBusMessage[])`.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the knex events are stored with as `eventBusPostgresConnection`, the database the dispatcher pool opens on (as a project config) as `eventBusPostgresConfig`, and the app's config as `eventBusPostgresAppConfig`. By default that is the application's knex (`PG_CONNECTION`); throws without one. With `database` set by the user (the modules SDK leaves `isSharedConnectionSymbol` off then), it is the knex of the module's own MikroORM connection (`manager`, opened by the SDK's connection loader for a module with models), and `loadDatabaseConfig("event_bus", options)` names the database. `db:migrate` already runs the module's migrations there (`buildMigrationScript` reads `options.database`).
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. `status` is `pending`, `waiting`, `dead` or `grouped`. `available_at` is the one time column: when a pending row is due, the lease end while `owner` holds it, when a dead row died, and when a grouped row expires. A partial unique index on `dedup_id` where `status` is `pending` or `waiting` enforces deduplication (`ON CONFLICT ... DO NOTHING` on insert).
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers, drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. Row ids come from a monotonic ULID, so one process's rows sort in emit order. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it, waiting up to 10s for deliveries in progress.
- Grouped events (`metadata.eventGroupId`) are inserted as `grouped` rows, which the claim never sees; interceptors and in-process subscribers don't run yet. `releaseGroupedEvents` reads the group in id order, runs interceptors (`isGrouped: true`) and in-process subscribers, then in one statement (`RELEASE_GROUP`) makes pending (or waiting, with an ordering key), due after their `delay_ms`, the rows with a queued subscriber whose `dedup_id` isn't already pending or waiting, and deletes the rest. `clearGroupedEvents` deletes the group's rows, or only the named events.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on a dedicated pool from `acquireDispatcherPool`, shared per process and database with the workflow engine's dispatchers (the first one sizes it). A claim (`claimSql`, `FOR UPDATE SKIP LOCKED`) sets `owner` and `available_at = now() + subscriberTimeoutMs + 10s` and increments `deliveries`. Then it runs the subscribers missing from `completed_subscriber_ids`, and deletes the row or records the failure: `attempts + 1`, the completed ids, and either the backoff or `status = 'dead'` once `attempts >= max_attempts`. Every write after the claim is guarded by `owner`.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- Ordering keys (`src/services/ordering.ts`): of a key's rows only the head is `pending`, so it is the only one the claim sees; the rest are `waiting`, ordered by `ordering_seq`, a position within the key assigned under the key's lock (last position + 1, so it starts over once the key drains). A partial unique index on `ordering_key` where `status = 'pending'` lets a key have one head. Every change to a key's queue (emit, group release, dead-letter retry, and the dispatcher deleting a head or making it dead) runs in `withOrderingKeys`: one transaction that takes `pg_advisory_xact_lock` per key (sorted), runs the change, then `PROMOTE_HEADS`. Unkeyed rows never open a transaction. The claim and its indexes are unchanged, so a long backlog on one key stays out of them. `SqlClient` has no transactions, so the provider runs them with `knex.transaction` and `fromKnex(trx)`.
- Idle mode (`idlePollIntervalMs`): the loop polls at that interval instead of `pollIntervalMs`. Before every sleep it reads `NEXT_DUE_AT` (the polling loop's look-ahead, done in every mode), so it sleeps until a delayed row, a backoff or a lease end is due. Every pass claims everything due. Periodic tasks are `whenActive`: they skip turns unless a statement went to the database in the last minute (the dispatcher's clients and the service's emit client report activity), but run at least every 12 hours. A value under 5 minutes logs a warning.
- Wakes: an emit, group release or dead-letter retry wakes this instance's dispatcher. Without one (a `server` instance) it publishes a wake through `notifier` instead. The notifier comes from `acquireRedisNotifier`, on the workflow engine's channel (`databaseChannel` with the `workflow_engine` prefix, from the app's database), on the `event_bus` wake target, so it shares the engine's Redis connections. Worker instances subscribe in the background with `events: false`; one claims each wake (`claimWake`, 100ms).
- Metrics: a pass samples `QUEUE_STATS` at most every 15 seconds, after its claim, so sampling never wakes an idle database. When the look-ahead finds nothing pending, depth drops to 0 without a sample.
- Periodic tasks delete dead rows older than 30 days and expired grouped rows, and give a head to any key left with waiting rows and none (only a manual change leaves one), when the dispatcher starts and then hourly.
- The claim orders by `priority, available_at, id`.
- Cutover from the Redis provider: `importMessages` inserts events queued elsewhere as `pending` rows (`IMPORT_MESSAGES`), with their attempts made, completed subscribers and due time, options read as by `emit` except `delay` and `orderingKey`. Row ids are a hash of `sourceId` and the insert is `ON CONFLICT DO NOTHING`, so re-importing an event still stored inserts nothing. `@medusajs/medusa`'s `move-redis-event-bus-jobs` migration script (disabled with `defineFileConfig` until this provider is the loaded event bus) feeds it from `drainQueuedEvents` in `@medusajs/event-bus-redis`. `db:migrate` runs scripts in `server` mode, so no dispatcher delivers between the import and the jobs' removal from Redis, which makes a re-run after a crash safe.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__, no database
yarn test:integration      # integration-tests/__tests__, needs Postgres (DB_HOST, DB_USERNAME, DB_PASSWORD)
yarn migration:create      # after changing the model; never edit migrations by hand
```

The integration suite uses `moduleIntegrationTestRunner`, which starts the app and so the module's dispatcher. Tests stop it in `beforeEach` (`medusaApp.onApplicationPrepareShutdown()`) and drive instances they construct on the same database. The suite runs twice: with events in the app database, and with `database` pointing at a second database that it creates and migrates through `buildMigrationScript`. The Redis tests need Redis (`REDIS_URL`, default `redis://localhost:6379`). Idle-mode tests count the statements on the shared dispatcher pool and the emit connection (knex `query` events).

The contract suite that holds the local, Redis and Postgres providers to one behavior lives in `integration-tests/modules` (`helpers/event-bus-contract/`, run by `__tests__/event-bus/contract/*.spec.ts`). Each provider declares how it differs (`EventBusContractBehaviour` in `helpers/event-bus-contract/types.ts`), and the tests assert the declared behavior. A change to how this provider behaves where the Redis provider's differs updates its declaration in `providers.ts` and the README's switching table. Run it from `integration-tests/modules` with `npx jest __tests__/event-bus/contract` (needs Postgres and Redis, and the built packages).

The load benchmark (emit latency, delivery lag, table growth, same or separate database, hot ordering key) lives in `integration-tests/benchmarks/event-bus-postgres`; its README says how to run it.

## Gotchas

- Differences from the Redis provider that apps switching see, asserted by the contract suite: `orderingKey` is honoured (Redis ignores it), failed deliveries are kept as dead letters (BullMQ removes them), deduplication ends once the event is delivered or dead (BullMQ honours `ttl`), and a subscriber past `subscriberTimeoutMs` fails its attempt (BullMQ lets it run).
- Deduplication lasts only while the first row is pending (including while it is being delivered). Once it is delivered or dead, the same id is accepted again; windows that outlast the message are not supported. Grouped rows don't hold their id until released, and `retryDeadLetters` skips a dead letter whose id is pending again.
- Unreleased groups are kept 24 hours by default, not the Redis provider's 10 minutes, so long-running workflows don't lose their events.
- Delivery is at least once: a subscriber can run more than once, for example after a crash.
- Subscribers need a stable `subscriberId` for partial retries to survive a restart: a generated id differs per process, so a retry on another process runs that subscriber again.
- With the default `attempts: 1`, a failed delivery becomes a dead letter at once (the Redis provider drops it). Dead letters are kept 30 days.
- A subscriber that exceeds `subscriberTimeoutMs` fails its attempt but keeps running in the background: it can't be cancelled.
- A row whose lease expired 3 times (its worker died while delivering it) becomes dead on its next claim without running its subscribers, so a message that kills its worker can't loop.
- A retrying or delayed head holds back its key. A head that goes dead lets the key continue; `retryDeadLetters` and `releaseGroupedEvents` put keyed rows at the end of their key. Order is the order the bus received the events (who took the key's lock first), not the order the emitters' transactions committed.
- A changed index `where` isn't picked up by `migration:create`: rename the index so the generated migration drops and recreates it (as `IDX_event_bus_message_dedup_queued` was).
- Without `notifier`, wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`, or `idlePollIntervalMs` in idle mode). In idle mode, also set `notifier` when server and worker instances are separate.
- The metrics' gauges are per dispatcher and report the last sample; an instance that doesn't deliver (`server`) reports none.
- Rows are deleted by id and owner, so a dispatcher that lost its lease (for example, the event loop stalled past `subscriberTimeoutMs + 10s`) can't overwrite the new owner's result; its subscribers have still run twice.
