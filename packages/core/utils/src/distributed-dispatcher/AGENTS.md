# Distributed dispatcher

Building blocks for workers that claim due rows of a Postgres table under a lease, extracted from the workflow engine (`@medusajs/workflow-engine`), which builds on it, as does the Postgres event bus. The engine imports it as `@medusajs/utils/distributed-dispatcher`, and modules as `@medusajs/framework/utils/distributed-dispatcher`. It is internal: application code does not use it.

## Architecture

- `postgres/client.ts`: `SqlClient`, the one method a dispatcher needs from a driver, with `fromPg` and `fromKnex`. `{ preparedStatements: true }` sends every statement as a named prepared statement (`statementName`, a hash of the text with a `wf_` prefix, kept from the engine so statement names did not change).
- `postgres/pool.ts`: `createDispatcherPool` opens a knex pool separate from the application's, on the same database, and `databaseChannel` names a notifier channel prefix after that database. `acquireDispatcherPool` shares one such pool per database in the process (keyed by `databaseChannel` with a `dispatcher-pool` prefix, so consumers with different channel prefixes share it); the first caller's size applies. With no database to name, the pool is not shared. The caller passes `createPgConnection` and `stripSslMode` (`ModulesSdkUtils` in `@medusajs/utils`), so this folder loads nothing else from utils. The settings come from the project config's database URL, or else from the shared connection: `createPgConnection` keeps the options it opened a connection with on the knex instance (`pgConnectionOptionsSymbol`, a `Symbol.for` key read here without an import), and the pool reuses them, credentials included. A connection that `createPgConnection` didn't open gets no pool of its own.
- `signals/`: the `Notifier` interface (`Notifier<Event>`: wakes plus the consumer's own event messages) and the in-process (`createMemoryNotifier`) and Redis (`createRedisNotifier`) notifiers. A wake names its target (`WakeMessage.target`, none for the default target): it reaches only subscribers of that target (`subscribe(..., { target })`), is coalesced per target, and is claimed per target (`claimWake(owner, ttlMs, target)`). `subscribe(..., { events: false })` drops event messages, for a consumer that only acts on wakes. `acquireRedisNotifier({ url, channel, connect, onConnectionLost })` (`signals/shared-redis.ts`) shares one Redis notifier, and its two connections, per URL and channel in the process; the caller brings the driver (`connect`), and the first caller's `connect` and `onConnectionLost` apply. The default target keeps the engine's Redis keys: `<channel>:wake` and `<channel>:wake-lock`; a named target uses `<channel>:wake:<target>` and `<channel>:wake-lock:<target>`.
- `runtime/`: the `Clock` (`systemClock`; tests pass a fake one), `jittered`, `sleep`, `waitAtMost`, and `PeriodicTasks`, which runs tasks on jittered intervals without overlapping a task's previous run. With `quiet`, a task marked `whenActive` skips the turns on which the caller reported no activity (`activity()`) in the last minute, but runs at least every `quiet.maxIdleMs`, so a database that suspends when unused can go idle.
- `runtime/polling-loop.ts`: `PollingLoop` claims due work (`claim(limit, track)`) until none is left, then sleeps until the poll interval, the next due time (`nextDueAt`), a `wakeAt` hint or a `wake()`. An item that is due but was not claimed is checked again after a second, not at once. It counts the items it handed out (`track`) against `capacity()`, and `stop(graceMs)` waits for them at most that long. The workflow engine's `Dispatcher` is a `PollingLoop` that claims timers and schedules in turns.
- `runtime/retry.ts` and `backoffSql` (`postgres/claim.ts`): capped exponential backoff, `baseDelayMs` doubled per failed attempt up to `maxDelayMs`, in JS and in SQL. Keep the two the same.
- `postgres/claim.ts`: `claimSql` writes the claim statement: it sets the owner and lease columns of up to `limit` due rows, chosen with `FOR UPDATE SKIP LOCKED`, so instances never wait for each other's claims. Table, key, columns and the due condition are parameters. The engine's timer, schedule and outbox claims are built with it, and their text did not change in the move (statement names hash the text). `msInterval` turns milliseconds into an interval.
- `shared.ts`: `acquireShared(key, create, close)` hands every caller in the process the same value for a key, so the consumers of one database share one notifier and one dispatcher pool. The first caller creates it with its settings, and the last `release()` closes it.

`index.ts` exports everything, as the `./distributed-dispatcher` subpath of `@medusajs/utils` (re-exported as `@medusajs/framework/utils/distributed-dispatcher`). It is not part of the `@medusajs/utils` index.

## Development

```bash
cd packages/core/utils
yarn run -T jest src/distributed-dispatcher   # unit tests, __tests__
```

Most of this code is also covered by the workflow engine's suites (`packages/core/workflow-engine`) and the Workflow Engine Module's (`packages/modules/workflows`). Run them after a change here.

## Gotchas

- Import nothing from the rest of `@medusajs/utils` here, only Node built-ins and this folder. The engine loads it through the subpath, which keeps it at a few dozen modules instead of the whole utils index (about 1,700).
- A notifier is a latency hint: messages may be lost and polling must still find all work. Several consumers can share one Redis notifier, and so its two connections: the Redis notifier counts subscribers per channel and unsubscribes a channel only when its last subscriber leaves. Event messages reach every subscriber, whatever its target.

- Behaviour changes here change the workflow engine, which is still behind the `workflow_engine_v2` flag. Keep moves pure and check both suites. A change to `claimSql` or `backoffSql` output changes the engine's statements and their prepared statement names.
- A pool from `createDispatcherPool` has `min: 0`, so it opens nothing until a statement needs it, and an acquire timeout of 2 seconds plus the connect timeout (5 seconds by default), since the acquire timeout also covers opening a connection.
