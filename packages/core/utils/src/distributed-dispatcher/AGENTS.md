# Distributed dispatcher

Building blocks for workers that claim due rows of a Postgres table under a lease, extracted from the workflow engine (`@medusajs/workflow-engine`), which builds on it, as does the Postgres event bus. The engine imports it as `@medusajs/utils/distributed-dispatcher`, and modules as `@medusajs/framework/utils/distributed-dispatcher`. It is internal: application code does not use it.

## Architecture

- `postgres/client.ts`: `SqlClient`, the one method a dispatcher needs from a driver, with `fromPg` and `fromKnex`. `{ preparedStatements: true }` sends every statement as a named prepared statement (`statementName`, a hash of the text with a `wf_` prefix, kept from the engine so statement names did not change).
- `postgres/pool.ts`: `createDispatcherPool` opens a knex pool separate from the application's, on the same database, and `databaseChannel` names a notifier channel prefix after that database. The caller passes `createPgConnection` and `stripSslMode` (`ModulesSdkUtils` in `@medusajs/utils`), so this folder loads nothing else from utils.

`index.ts` exports everything, as the `./distributed-dispatcher` subpath of `@medusajs/utils` (re-exported as `@medusajs/framework/utils/distributed-dispatcher`). It is not part of the `@medusajs/utils` index.

## Development

```bash
cd packages/core/utils
yarn run -T jest src/distributed-dispatcher   # unit tests, __tests__
```

Most of this code is also covered by the workflow engine's suites (`packages/core/workflow-engine`) and the Workflow Engine Module's (`packages/modules/workflows`). Run them after a change here.

## Gotchas

- Import nothing from the rest of `@medusajs/utils` here, only Node built-ins and this folder. The engine loads it through the subpath, which keeps it at a few dozen modules instead of the whole utils index (about 1,700).
- Behaviour changes here change the workflow engine, which is still behind the `workflow_engine_v2` flag. Keep moves pure and check both suites.
- A pool from `createDispatcherPool` has `min: 0`, so it opens nothing until a statement needs it, and an acquire timeout of 2 seconds plus the connect timeout (5 seconds by default), since the acquire timeout also covers opening a connection.
