# @medusajs/queue-core

Building blocks for work queues kept in a Postgres table, extracted from the workflow engine (`@medusajs/workflow-engine`), which builds on it. It has no Medusa dependencies: the engine depends on it, and `@medusajs/framework` depends on the engine. It is internal: application code does not use it.

## Architecture

- `src/postgres/client.ts`: `SqlClient`, the one method a queue needs from a driver, with `fromPg` and `fromKnex`. `{ preparedStatements: true }` sends every statement as a named prepared statement (`statementName`, a hash of the text with a `wf_` prefix, kept from the engine so statement names did not change).
- `src/postgres/pool.ts`: `createQueuePool` opens a knex pool separate from the application's, on the same database, and `queueChannel` names a notifier channel prefix after that database. `acquireQueuePool` shares one such pool per database in the process (keyed by `queueChannel` with a `queue-pool` prefix, so consumers with different channel prefixes share it); the first caller's size applies. With no database to name, the pool is not shared. The caller passes `createPgConnection` and `stripSslMode` (`ModulesSdkUtils` in `@medusajs/utils`), so this package does not depend on Medusa.
- `src/signals/`: the `Notifier` interface (`Notifier<Event>`: wakes plus the consumer's own event messages) and the in-process (`createMemoryNotifier`) and Redis (`createRedisNotifier`) notifiers. A wake names its queue (`WakeMessage.queue`, none for the default queue): it reaches only subscribers of that queue (`subscribe(..., { queue })`), is coalesced per queue, and is claimed per queue (`claimWake(owner, ttlMs, queue)`). `subscribe(..., { events: false })` drops event messages, for a consumer that only acts on wakes. `acquireRedisNotifier({ url, channel, connect, onConnectionLost })` (`src/signals/shared-redis.ts`) shares one Redis notifier, and its two connections, per URL and channel in the process; the caller brings the driver (`connect`), and the first caller's `connect` and `onConnectionLost` apply. The default queue keeps the engine's Redis keys: `<channel>:wake` and `<channel>:wake-lock`; a named queue uses `<channel>:wake:<queue>` and `<channel>:wake-lock:<queue>`.
- `src/runtime/`: the `Clock` (`systemClock`; tests pass a fake one), `jittered`, `sleep`, `waitAtMost`, and `PeriodicTasks`, which runs tasks on jittered intervals without overlapping a task's previous run. With `quiet`, a task marked `whenActive` skips the turns on which the caller reported no activity (`activity()`) in the last minute, but runs at least every `quiet.maxIdleMs`, so a database that suspends when unused can go idle.
- `src/runtime/polling-loop.ts`: `PollingLoop` claims due work (`claim(limit, track)`) until none is left, then sleeps until the poll interval, the next due time (`nextDueAt`), a `wakeAt` hint or a `wake()`. An item that is due but was not claimed is checked again after a second, not at once. It counts the items it handed out (`track`) against `capacity()`, and `stop(graceMs)` waits for them at most that long. The workflow engine's `Dispatcher` is a `PollingLoop` that claims timers and schedules in turns.
- `src/runtime/retry.ts` and `backoffSql` (`src/postgres/claim.ts`): capped exponential backoff, `baseDelayMs` doubled per failed attempt up to `maxDelayMs`, in JS and in SQL. Keep the two the same.
- `src/postgres/claim.ts`: `claimSql` writes the claim statement: it sets the owner and lease columns of up to `limit` due rows, chosen with `FOR UPDATE SKIP LOCKED`, so instances never wait for each other's claims. Table, key, columns and the due condition are parameters. The engine's timer, schedule and outbox claims are built with it, and their text did not change in the move (statement names hash the text). `msInterval` turns milliseconds into an interval.
- `src/shared.ts`: `acquireShared(key, create, close)` hands every caller in the process the same value for a key, so the consumers of one database share one notifier and one dispatcher pool. The first caller creates it with its settings, and the last `release()` closes it.

Exports: `"."` for the runtime parts, `"./postgres"` for the Postgres ones.

## Development

```bash
yarn build
yarn test                       # unit tests, src/**/__tests__
```

Most of this code is also covered by the workflow engine's suites (`packages/core/workflow-engine`) and the Workflow Engine Module's (`packages/modules/workflows`). Run them after a change here.

## Gotchas

- A notifier is a latency hint: messages may be lost and polling must still find all work. Several consumers can share one Redis notifier, and so its two connections: the Redis notifier counts subscribers per channel and unsubscribes a channel only when its last subscriber leaves. Event messages reach every subscriber, whatever its queue.

- Behaviour changes here change the workflow engine, which is still behind the `workflow_engine_v2` flag. Keep moves pure and check both suites. A change to `claimSql` or `backoffSql` output changes the engine's statements and their prepared statement names.
- A pool from `createQueuePool` has `min: 0`, so it opens nothing until a statement needs it, and an acquire timeout of 2 seconds plus the connect timeout (5 seconds by default), since the acquire timeout also covers opening a connection.
