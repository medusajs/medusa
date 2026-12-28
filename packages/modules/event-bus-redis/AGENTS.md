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
  - `drainOnly`: registered under its own key next to another event bus, the module's worker delivers the jobs left in its queue with the subscribers of `event_bus` from its container: the `eventToSubscribersMap` getter returns that bus's map (every Medusa event bus extends `AbstractEventBusModuleService`, which exposes it, and the workflow-engine-v2 wrapper forwards the getter). `onApplicationStart` checks `event_bus` is another bus with a `Map` there, or warns and doesn't run the worker. On `worker`/`shared` instances it logs the queue's depth (`getJobCounts`) every minute, and after `drainOnly.durationMs` (default 10 minutes, `DEFAULT_DRAIN_DURATION_MS`) closes the worker and logs what's left, which stays in Redis. On Medusa Cloud, `defineConfig` registers it as `event_bus_redis_drain` when `MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE=redis`, `REDIS_URL` is set and `event_bus` isn't the Redis bus.
- Used automatically on Medusa Cloud when `REDIS_URL` is set (with `workerOptions: { concurrency: 1 }`).
- Emit options (second arg of `emit`): BullMQ job options plus `internal` and `groupedEventsTTL` (seconds, default 600). Per-message `options` override both.
- Methods: `emit`, `subscribe` (supports `"*"`; `{ inProcess: true }` as the third argument runs it in-process, see Gotchas), `unsubscribe`, `releaseGroupedEvents`, `clearGroupedEvents(eventGroupId, { eventNames? })`, `addInterceptor`.
- No data models, links, or providers.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/event/redis.md, https://docs.medusajs.com/resources/infrastructure-modules/event.md

## Architecture

- `src/loaders/index.ts`: creates the ioredis connection and registers `eventBusRedisConnection`, `eventBusRedisQueueName`, `eventBusRedisQueueOptions`, `eventBusRedisWorkerOptions`, `eventBusRedisJobOptions`.
- `src/services/event-bus-redis.ts`:
  - One BullMQ `Queue` (prefix `RedisEventBusService`). A `Worker` is created only when the module's `worker_mode` is not `"server"`, and started (not awaited) in `onApplicationStart`, in drain mode only once `event_bus` checks out.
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
- BullMQ v6 rejects custom job ids containing `:`, so `jobId` colons are replaced with `|` before jobs are added (including released grouped events). Look jobs up in BullMQ by the replaced id. The deprecated `debounce` option (removed in v6) is passed as `deduplication`. `orderingKey` (ordering on the Postgres provider) is removed before jobs reach BullMQ, so it has no effect here; the first job that carries one logs a warning, once per instance.
- Event payloads are JSON-serialized into Redis; metadata dates are restored with `parseEventMetadataDates`, but `data` is not.
