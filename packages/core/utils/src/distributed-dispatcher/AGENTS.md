# Distributed dispatcher

Building blocks for workers that claim due rows of a Postgres table under a lease: claim and backoff SQL, a polling loop, notifiers that wake other instances, and periodic tasks. Extracted from the workflow engine (`@medusajs/workflow-engine`), which builds on it, as does the Postgres event bus. The engine imports it as `@medusajs/utils/distributed-dispatcher`, and modules as `@medusajs/framework/utils/distributed-dispatcher`. It is internal: application code does not use it.

## Architecture

- `postgres/client.ts`: `SqlClient`, the one method a dispatcher needs from a driver, with `fromPg` and `fromKnex`. With `{ preparedStatements: true }`, statements are sent as named prepared statements (`statementName`, a hash of the text).
- `postgres/claim.ts`: `claimSql` writes the claim statement, which leases up to `limit` due rows chosen with `FOR UPDATE SKIP LOCKED`, so instances never wait for each other. The rows are picked in a `MATERIALIZED` CTE: picked in an `IN` subquery of the update, a plan that runs the subquery once per scanned row claims many times `limit`. An `alias` names the table in both the pick and the update, so `where`, `orderBy`, `alsoSet` and `returning` can all use it. It rejects a `table`, `alias`, `key` or column that is not a plain identifier; the other parts are pasted in as SQL and must be constants. `backoffSql` is the SQL form of `retryDelayMs` (`runtime/retry.ts`); keep the two the same.
- `runtime/polling-loop.ts`: `PollingLoop` claims due work until none is left, then sleeps until the poll interval, the next due time, a `wakeAt` hint or a `wake()`. A pass that failed is retried after 1s, backing off to 60s, if that is sooner than the poll interval. It counts handed-out items against `capacity()`, and `stop(graceMs)` waits for them at most that long.
- `runtime/periodic.ts`: `PeriodicTasks` runs tasks on jittered intervals, never overlapping a task's previous run. With `quiet`, `whenActive` tasks skip turns without recent `activity()`, so a database that suspends when unused can go idle.
- `runtime/clock.ts`: the `Clock` (`systemClock`; tests pass a fake one), `jittered`, `sleep`, `waitAtMost`.
- `signals/`: the `Notifier` interface and the in-process (`createMemoryNotifier`) and Redis (`createRedisNotifier`) notifiers. A wake names a target (`WakeMessage.target`, none for the default target): it reaches only that target's subscribers, and is coalesced and claimed per target. `subscribe(..., { events: false })` drops event messages, for a consumer that only acts on wakes. Redis keys: `<channel>:wake[:<target>]`, `<channel>:wake-lock[:<target>]`, `<channel>:events`. `acquireRedisNotifier` (`signals/shared-redis.ts`) shares one Redis notifier, and its two connections, per URL and channel in the process; the caller brings the driver (`connect`), and every caller's `onConnectionLost` is called until it releases. A notifier keeps one `message` listener on its subscriber connection, and drops a target's wake window once it closes. `flush()` sends the wakes held back by a window; closing the shared Redis notifier does so first.
- `shared.ts`: `acquireShared(key, create, close)` hands every caller in the process the same value for a key. The first caller creates it, the last `release()` closes it, and an undefined value is not kept.

The dedicated Postgres pool (`createDispatcherPool`, `acquireDispatcherPool`, `databaseChannel`) is not here, because it needs `createPgConnection`: it lives in `src/modules-sdk/dispatcher-pool.ts` and is exported from `@medusajs/utils` (`ModulesSdkUtils`).

## Development

```bash
cd packages/core/utils
yarn run -T jest src/distributed-dispatcher src/modules-sdk/__tests__/dispatcher-pool
```

The workflow engine's suites (`packages/core/workflow-engine`) and the Workflow Engine Module's (`packages/modules/workflows`) also cover this code. Run them after a change here.

## Gotchas

- Import nothing from the rest of `@medusajs/utils` here, only Node built-ins and this folder. The engine loads it through the subpath, which keeps it at a few dozen modules instead of the whole utils index (about 1,700).
- A notifier is a latency hint: messages may be lost, and polling must still find all work. The Redis notifier counts subscribers per channel and unsubscribes a channel only when its last subscriber leaves, so consumers can share it. Event messages reach every subscriber, whatever its target.
- The workflow engine is still behind the `workflow_engine_v2` flag, and behaviour changes here change it. Run both suites.
