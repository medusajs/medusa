# @medusajs/queue-core

Building blocks for work queues kept in a Postgres table, extracted from the workflow engine (`@medusajs/workflow-engine`), which builds on it. It has no Medusa dependencies: the engine depends on it, and `@medusajs/framework` depends on the engine. It is internal: application code does not use it.

## Architecture

- `src/postgres/client.ts`: `SqlClient`, the one method a queue needs from a driver, with `fromPg` and `fromKnex`. `{ preparedStatements: true }` sends every statement as a named prepared statement (`statementName`, a hash of the text with a `wf_` prefix, kept from the engine so statement names did not change).
- `src/postgres/pool.ts`: `createQueuePool` opens a knex pool separate from the application's, on the same database, and `queueChannel` names a notifier channel prefix after that database. The caller passes `createPgConnection` and `stripSslMode` (`ModulesSdkUtils` in `@medusajs/utils`), so this package does not depend on Medusa.

Exports: `"."` for the runtime parts, `"./postgres"` for the Postgres ones.

## Development

```bash
yarn build
yarn test                       # unit tests, src/**/__tests__
yarn test:integration           # Postgres and Redis tests in integration-tests/__tests__
```

Most of this code is also covered by the workflow engine's suites (`packages/core/workflow-engine`) and the Workflow Engine Module's (`packages/modules/workflows`). Run them after a change here.

## Gotchas

- Behaviour changes here change the workflow engine, which is still behind the `workflow_engine_v2` flag. Keep moves pure and check both suites.
- A pool from `createQueuePool` has `min: 0`, so it opens nothing until a statement needs it, and an acquire timeout of 2 seconds plus the connect timeout (5 seconds by default), since the acquire timeout also covers opening a connection.
