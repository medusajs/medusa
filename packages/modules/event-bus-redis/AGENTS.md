# @medusajs/event-bus-redis

Redis Event Bus Module (`Modules.EVENT_BUS`, container key `"event_bus"`). A BullMQ-backed `IEventBusModuleService` for production: events are queued in Redis and processed by worker-mode instances, with optional retries and priorities.

## Using this package

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl: process.env.EVENTS_REDIS_URL,
        jobOptions: { attempts: 3, removeOnComplete: { age: 3600 } },
      },
    },
  ],
})
```

- Options (`EventBusRedisModuleOptions`, `src/types/index.ts`):
  - `redisUrl` (required), `redisOptions` (ioredis, spread over `{ maxRetriesPerRequest: null, enableReadyCheck: false, lazyConnect: true }`)
  - `queueName` (default `"events-queue"`), `queueOptions`, `workerOptions` (BullMQ, without `connection`)
  - `jobOptions`: defaults for every emitted job (BullMQ `JobsOptions`), overridable per `emit`.
  - `moveQueuedEvents` (`true` or `{ intervalMs?, windowMs?, batchSize? }`): the module only moves its queue to the application's event bus (`event_bus` in its container) with `sweepQueuedEvents`, from `onApplicationStart` on `worker`/`shared` instances, and stops it at shutdown. Register it under its own key next to the new event bus. It creates no `Worker` (its subscribers are on the other bus, so a worker would complete jobs undelivered), and warns and moves nothing when `event_bus` lacks `importMessages`/`deleteImportedMessages` or is itself. On Medusa Cloud, `defineConfig` registers it as `event_bus_redis_queue` when `REDIS_URL` is set and the event bus is `@medusajs/medusa/event-bus-postgres`.
- Used automatically on Medusa Cloud when `REDIS_URL` is set (with `workerOptions: { concurrency: 1 }`).
- Emit options (second arg of `emit`): BullMQ job options plus `internal` and `groupedEventsTTL` (seconds, default 600). Per-message `options` override both.
- Methods: `emit`, `subscribe` (supports `"*"`; `{ inProcess: true }` as the third argument runs it in-process, see Gotchas), `unsubscribe`, `releaseGroupedEvents`, `clearGroupedEvents(eventGroupId, { eventNames? })`, `addInterceptor`.
- `drainQueuedEvents({ redisUrl, redisOptions?, queueName?, prefix?, batchSize?, onNotRemoved?, includeOrphanedActive?, exclusive?, signal? }, move)` (`src/utils/drain-queued-events.ts`): hands the queue's waiting, prioritized and delayed jobs (`QueuedEventJob`: options, `attemptsMade`, `completedSubscriberIds`, due time: when added for waiting and prioritized jobs, the delayed set's score for delayed ones, and `position` across the whole drain) to `move` in batches of at most `batchSize`, in the order they were added, and removes each batch once `move` resolves. `sourceId` is `<queue>:<job id>:<job timestamp>`, so a reused custom `jobId` gets a new one. `jobId` is handed back as emitted (`addJobs` stores it with `:` replaced by `|`). Jobs whose removal returns 0 (a worker locked them) or fails go to `onNotRemoved` and aren't read again; a failed removal then rethrows. `includeOrphanedActive` also moves active jobs without a `<prefix>:<queue>:<id>:lock` key (their worker died; BullMQ's `remove` refuses locked jobs). `exclusive` takes `<prefix>:<queue>:drain-lock` (`SET NX PX 60000`, refreshed every batch, released by token) and returns `busy` without reading when another drain holds it. `signal` stops after the current batch. The connection gives up after 3 retries instead of retrying forever. Returns `{ read, moved, busy }`.
- `sweepQueuedEvents({ redisUrl, logger, intervalMs?, windowMs?, ... }, target)` (`src/utils/sweep-queued-events.ts`): runs an exclusive drain with `includeOrphanedActive` into `target.importMessages` (copies of jobs left in the queue go to `target.deleteImportedMessages`) at once and every `intervalMs` (60s), until no sweep found anything for `windowMs` (30 minutes) since the start. Failures are logged and retried at the next sweep; `stop()` aborts after the current batch and waits for it. Used by `moveQueuedEvents`, sweeping up what instances still on this provider add during a rolling deploy.
- No data models, links, or providers.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event/redis.md, https://docs.medusajs.com/resources/infrastructure-modules/event.md

## Architecture

- `src/loaders/index.ts`: creates the ioredis connection and registers `eventBusRedisConnection`, `eventBusRedisQueueName`, `eventBusRedisQueueOptions`, `eventBusRedisWorkerOptions`, `eventBusRedisJobOptions`.
- `src/services/event-bus-redis.ts`:
  - One BullMQ `Queue` (prefix `RedisEventBusService`). A `Worker` is created only when the module's `worker_mode` is not `"server"` and `moveQueuedEvents` is off, and started (not awaited) in `onApplicationStart`.
  - Grouped events (`metadata.eventGroupId`) are `RPUSH`ed to `staging:<eventGroupId>` with a TTL, and moved to the queue on `releaseGroupedEvents`.
  - `worker_` runs all subscribers for the job's event plus `"*"`, records successful subscriber IDs in `completedSubscriberIds`, and on retry only re-runs the failed ones.
- Job defaults: `removeOnComplete: true`, `attempts: 1`, priority `EventPriority.DEFAULT` or `EventPriority.LOWEST` for `internal` events. Precedence: message options, then emit options, then `jobOptions`.

## Development

```bash
yarn build
yarn test                  # src/services/__tests__/ (mocked BullMQ)
yarn test:integration      # integration-tests/__tests__/index.spec.ts, needs Redis at REDIS_URL (default localhost:6379); loads the built `dist`, so run `yarn build` first
```

The contract suite shared with the other event bus providers lives in `integration-tests/modules` (`helpers/event-bus-contract/`). It asserts the behavior this provider declares in `providers.ts` where providers differ, so a behavior change updates that declaration.

## Gotchas

- In-process subscribers (`subscribe(..., { inProcess: true })`) run on the instance that calls `emit` (ignoring `delay`), or `releaseGroupedEvents` for a grouped event, at most once and without retries. `emit` doesn't wait for them, and their errors are logged. They don't count as subscribers for queueing, and `worker_` never runs them. Nothing is queued for them, so if the instance crashes before one finishes, it misses the event: use them only for work that is safe to miss, such as cache invalidation.
- Events are only queued if the emitting process has a regular (not in-process) subscriber for that name (or `"*"`). Subscribers are loaded in every worker mode for this reason, even though only worker/shared instances process jobs.
- With the default `attempts: 1`, failed subscribers are logged and never retried. Set `attempts` (and backoff) in `jobOptions` or per emit.
- Missing `redisUrl` throws at load time; a failed connection is only logged.
- Grouped events that are never released expire after `groupedEventsTTL` (600s default). Long-running workflows need a higher TTL.
- Priorities outside `1..EventPriority.LOWEST` are replaced with the default, with a warning. `EventPriority.LOWEST` (2,097,151) is BullMQ's maximum priority; BullMQ throws above it.
- BullMQ v6 rejects custom job ids containing `:`, so `jobId` colons are replaced with `|` before jobs are added (including released grouped events). Look jobs up in BullMQ by the replaced id. The deprecated `debounce` option (removed in v6) is passed as `deduplication`.
- Event payloads are JSON-serialized into Redis; metadata dates are restored with `parseEventMetadataDates`, but `data` is not.
