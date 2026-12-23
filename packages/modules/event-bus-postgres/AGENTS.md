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

- Options (`EventBusPostgresModuleOptions`, `src/types/index.ts`): `concurrency` (events an instance delivers at once, default 10), `pollIntervalMs` (default 1000), `subscriberTimeoutMs` (default 60000), `deadLetterRetentionDays` (default 30), `jobOptions` (`{ attempts?, backoff?, delay?, priority? }` defaults for every emit), `idlePollIntervalMs` (turns on idle mode and replaces `pollIntervalMs`; both must be positive and finite, or the constructor throws), `notifier` (`{ type: "redis", url }`, required explicitly; any other value throws), `database` (the modules SDK's per-module database option).
- Metrics (OpenTelemetry, meter `@medusajs/event-bus-postgres`, `src/services/metrics.ts`): `event_bus.deliveries` (counter: `event_name`, `subscriber_id` or `anonymous` for a generated id, `outcome`), `event_bus.delivery.duration` (histogram, ms: `event_name`, buckets at 100, 1000 and 10000 ms, 6 series per event), `event_bus.dead_letters` (counter: `event_name`), `event_bus.queue.depth` (gauge: `event_name`, `status`) and `event_bus.queue.lag` (gauge, ms: age of the oldest due pending row per event). No-ops unless the app registers a meter provider (`registerOtel({ metricReaders })`).
- Emit options (`EventBusPostgresEmitOptions`), with the Redis provider's precedence: message options, then emit options, then `jobOptions`.
  - `attempts` (default 1) and `backoff` (a number of ms, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`).
  - `delay` (ms, at most one year, lowered with a warning): sets `available_at`. A grouped event keeps it in `delay_ms` and waits from its release.
  - `priority` (1 to `EventPriority.LOWEST`, lower is claimed first): defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` with `internal: true`. An invalid priority or delay falls back to the default with a warning per event, as in the Redis provider.
  - `jobId`, `deduplication.id` (or deprecated `debounce.id`): stored as `dedup_id` (`job:<id>` / `dedup:<id>`, kept apart as in BullMQ; `jobId` wins). An emit is dropped while a pending row holds the same `dedup_id`.
  - `groupedEventsTTL` (seconds): when an unreleased group expires, at least 24 hours and at most one year. An expired group is no longer released.
  - Anything else (BullMQ options, `deduplication.ttl`/`extend`/`replace`) is ignored with one warning per name.
- Methods: `emit`, `subscribe` (supports `"*"` and `{ inProcess: true }`), `unsubscribe`, `addInterceptor`, `releaseGroupedEvents`, `clearGroupedEvents(id, { eventNames? })`, and, on this provider only, `listDeadLetters({ eventName?, limit?, offset? })` (`limit` at most 500), `retryDeadLetters(ids)`, and `importMessages(messages: ImportedEventBusMessage[])` (`IEventBusImportTarget` in `@medusajs/types`), typed by `IPostgresEventBusService` (`container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)`).
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event.md, https://docs.medusajs.com/learn/fundamentals/events-and-subscribers.md

## Architecture

- `src/loaders/index.ts`: registers the knex events are stored with as `eventBusPostgresConnection` and the app's config as `eventBusPostgresConfig`. By default the knex is the application's (`PG_CONNECTION`); throws without one. With `database` set by the user (the modules SDK leaves `isSharedConnectionSymbol` off then), it is the module's own connection (`manager`, which the SDK's connection loader opens before this loader runs), and `eventBusPostgresDatabase` names that database for the dispatcher pool (`acquireDispatcherPool`'s `database` option), except with `database.connection`, where the dispatcher claims through that connection: `loadDatabaseConfig` would fill the URL from `DATABASE_URL`, usually the app's database. `eventBusPostgresOwnDatabase` keeps the app's config away from the dispatcher pool then. `db:migrate` already runs the module's migrations there.
- `src/models/event-bus-message.ts` + `src/migrations/`: the table. Its comments explain the columns, `available_at` in particular. A partial unique index on pending rows' `dedup_id` enforces deduplication (`ON CONFLICT ... DO NOTHING`).
- `src/services/event-bus-postgres.ts`: `emit` runs interceptors and in-process subscribers before the insert, as the Redis provider does, so a failed insert after they ran rejects the emit and a retried emit runs them again. It then drops events without a queued subscriber (event name or `"*"`), and inserts the rest in one statement on the application's pool. Row ids come from a monotonic ULID, so one process's rows sort in emit order. `onApplicationStart` starts a `Dispatcher` unless `worker_mode` is `server`; both shutdown hooks stop it.
- Grouped events (`metadata.eventGroupId`) are inserted as `grouped` rows, which the claim never sees, unless nothing would see them at release (no queued or in-process subscriber, no interceptor). `releaseGroupedEvents` takes the group first, in one statement (`RELEASE_GROUP`) that deletes its rows and inserts again as pending, same ids, those with a queued subscriber, so dedup applies on insert. Only then do interceptors (`isGrouped: true`) and in-process subscribers run, on every row taken, so a group released twice runs them once. `clearGroupedEvents` deletes the group's rows, or only the named events.
- `src/services/dispatcher.ts`: a `PollingLoop` and `PeriodicTasks` from `@medusajs/framework/utils/distributed-dispatcher`, on the pool from `ModulesSdkUtils.acquireDispatcherPool`, shared per process and database with the workflow engine's dispatchers (it grows to the largest size requested). The claim orders by `priority, available_at, id`, which the claim index matches in full, and leases a row for `subscriberTimeoutMs + 10s` plus the pool's acquire timeout, which no delivery outlives, so leases are never renewed. `deliveries` counts claims and `attempts` counts recorded failures; their gap is the leases that expired. Every write after the claim matches on `owner`. A successful delivery deletes its row and claims the next due one for its slot in one statement (`DELETE_AND_CLAIM_NEXT`), so a busy slot doesn't wait for the next poll; it claims nothing while stopping or while hung subscribers hold the slots.
- `src/services/sql.ts`: every statement. `src/utils/delivery-options.ts`: option precedence and backoff delays (exponential uses the distributed dispatcher's `retryDelayMs`).
- Idle mode (`idlePollIntervalMs`): the loop polls at that interval instead of `pollIntervalMs`. A failed pass is retried after 1s, backing off to 60s, not at the next poll. Before every sleep it reads `NEXT_DUE_AT` (the polling loop's look-ahead, done in every mode), so it sleeps until a delayed row, a backoff or a lease end is due. Every pass claims everything due. Periodic tasks are `whenActive`: they skip turns unless a statement went to the database in the last minute (the dispatcher's clients and the service's emit client report activity), but run at least every 12 hours. A value under 5 minutes logs a warning.
- Wakes: an emit, group release or dead-letter retry wakes this instance's dispatcher. Without one (a `server` instance) it publishes a wake through `notifier` instead. The notifier comes from `acquireRedisNotifier`, on the workflow engine's channel (`databaseChannel` with the `workflow_engine` prefix, from the app's database), on the `event_bus` wake target, so it shares the engine's Redis connections. Worker instances subscribe in the background with `events: false`; one with a free slot claims each wake (`claimWake`, 100ms; if that fails or takes over 1s it runs a pass anyway), and a worker without one leaves it to others. A worker whose slots are full forwards the wakes of its own emits. A pass that fills the free slots, when a wake caused it or they are more than half of `concurrency`, releases this worker's claim and publishes another wake (`onBacklog`), so a burst reaches the other workers; without the release they lose the claim to it. A connection change on the notifier runs a pass, catching up on wakes lost while disconnected, and subscribes again if subscribing had failed. `onApplicationPrepareShutdown` stops acting on wakes, drains, and always wakes another worker (release, then publish), which takes over handed-back rows, retries and delayed events; it waits at most 1s for each Redis step. The notifier closes only in `onApplicationShutdown`, so events other modules emit while draining still wake a worker. The notifier starts in `onApplicationStart`, on every instance.
- Metrics: after a claim, without holding up the next one, a pass samples `PENDING_STATS` at most every 15 seconds and `DEAD_STATS` (index-only, on `IDX_event_bus_message_dead`) every 5 minutes, so sampling never wakes an idle database. In idle mode a pass that skipped its pending sample schedules one for when it is due, unless the queue drains, so the gauges don't keep a burst's depth until the next pass. Each sample runs in a transaction (`sampleIn`) that takes `SAMPLE_LOCK` (`pg_try_advisory_xact_lock`) and sets a 1s statement timeout: one instance samples at a time, the others skip their turn, and a slow scan doesn't hold the shared pool past its 2s acquire wait. When the look-ahead finds nothing pending, pending depth drops to 0 without a sample, and a sample that started before that is dropped.
- Periodic tasks delete dead rows older than `deadLetterRetentionDays` (using `IDX_event_bus_message_dead_available_at`) and expired grouped rows (using `IDX_event_bus_message_group_expiry`), skipping rows another instance's purge holds, when the dispatcher starts and then hourly.
- Cutover from the Redis provider: `importMessages` inserts events queued elsewhere as `pending` rows (`IMPORT_MESSAGES`), with their attempts made, completed subscribers and due time, options read as by `emit` except `delay`. Each row's `position` (given across calls, or its index in the call) is added to its due time in microseconds, so events due in the same millisecond are claimed in that order. Row ids are a hash of `sourceId` and the insert is `ON CONFLICT DO NOTHING`, so re-importing an event still stored inserts nothing; once delivered and deleted, it would be inserted again. Imported waiting events keep the time they were added, so the pending-lag gauge jumps while a queue is imported.
- `@medusajs/event-bus-redis`'s `moveQueuedEvents` mode feeds it, finding this provider through `isEventBusImportTarget`. `defineConfig` registers that mode on Medusa Cloud when `REDIS_URL` is set and the event bus is this provider (`MEDUSA_CLOUD_EVENT_BUS=postgres` picks it there) and `MEDUSA_CLOUD_MOVE_REDIS_EVENT_BUS_QUEUE=true`. Self-hosted projects drain the old event bus before switching (README), or register that mode themselves.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__, no database
yarn test:integration      # integration-tests/__tests__, needs Postgres (DB_HOST, DB_USERNAME, DB_PASSWORD)
yarn migration:create      # after changing the model; never edit migrations by hand
```

The integration suite uses `moduleIntegrationTestRunner`, which starts the app and so the module's dispatcher. Tests stop it in `beforeEach` (`medusaApp.onApplicationPrepareShutdown()`) and drive instances they construct on the same database. The suite runs in the app database, and again in part (boot, delivery, idle mode) with `database` pointing at a second database that it creates and migrates through `buildMigrationScript` (`sameDatabaseOnly` marks the rest). The Redis tests need Redis (`REDIS_URL`, default `redis://localhost:6379`). The idle-mode integration test counts the statements on the shared dispatcher pool and the emit connection (knex `query` events); idle timing, look-ahead and maintenance are covered on a fake clock in `dispatcher.spec.ts`.

The contract suite that holds the local, Redis and Postgres providers to one behavior lives in `integration-tests/modules` (`helpers/event-bus-contract/`, run by `__tests__/event-bus/contract/*.spec.ts`). Each provider declares how it differs (`EventBusContractBehaviour` in `helpers/event-bus-contract/types.ts`), and the tests assert the declared behavior. A change to how this provider behaves where the Redis provider's differs updates its declaration in `providers.ts` and the README's switching table. Run it from `integration-tests/modules` with `npx jest __tests__/event-bus/contract` (needs Postgres and Redis, and the built packages). Its Postgres adapter builds the service through this module's loader, and simulates a crashed instance by writing `owner` and `available_at` directly, so renaming those columns updates `providers.ts`.

The load benchmark (emit latency, delivery lag, table growth, same or separate database) lives in `integration-tests/benchmarks/event-bus-postgres`; its README says how to run it.

## Gotchas

- Differences from the Redis provider that apps switching see, asserted by the contract suite: failed deliveries are kept as dead letters (BullMQ removes them), deduplication ends once the event is delivered or dead (BullMQ honours `ttl`), and a subscriber past `subscriberTimeoutMs` fails its attempt (BullMQ lets it run).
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
- Without `notifier`, wake-ups are in-process only: an event emitted on a `server` instance is found by the worker's next poll (`pollIntervalMs`, or `idlePollIntervalMs` in idle mode). In idle mode, also set `notifier` when server and worker instances are separate.
- The metrics' gauges describe the whole queue and every dispatcher reports them, from its last sample: aggregate across instances with `max`. An instance that doesn't deliver (`server`) reports none.
- `subscriber_id` on `event_bus.deliveries` is the subscriber's id, or `anonymous` for one registered without a `subscriberId` (`SubscriberDescriptor.generatedId`), whose generated id differs per process.
- While the notifier's Redis is down, wakes are lost and events from other instances wait for the next poll (`idlePollIntervalMs` in idle mode); there is no shorter fallback poll, to let a suspended database sleep.
- A remote events database inherits the modules SDK's default TLS without certificate verification unless the module's `driverOptions` set `ssl`. The notifier's Redis must be trusted: a publisher can force claim passes (not inject events).
- In idle mode, nothing wakes another worker after a crash: the crashed worker's rows wait for the other workers' next pass, up to `idlePollIntervalMs`.
- Wakes sent within 50ms of each other are coalesced; a process that exits without the shutdown hooks (`medusa exec`) can lose the last one, and its events wait for the next poll.
- A `server` instance in idle mode without `notifier` logs a warning at start: its events wait for a worker's next idle poll.
