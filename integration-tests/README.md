# Integration tests

Full-stack integration tests for the Medusa monorepo. Test files boot a Medusa application against a fresh PostgreSQL database, mostly through `medusaIntegrationTestRunner` from [`@medusajs/test-utils`](../packages/medusa-test-utils).

## Suites

| Path | Workspace | What it tests |
| --- | --- | --- |
| [`http`](./http) | `integration-tests-http` | Store and Admin API routes over HTTP, grouped by resource under `http/__tests__`. App config: `http/medusa-config.js`. |
| [`modules`](./modules) | `integration-tests-modules` | Modules, links, Query, workflows, and subscribers running inside a Medusa application, under `modules/__tests__`. App config: `modules/medusa-config.ts`. |

Shared code:

- [`helpers`](./helpers): fixtures and helpers such as `createAdminUser` and `adminHeaders`.
- [`environment-helpers`](./environment-helpers): helpers to bootstrap and run a test server.
- [`setup-env.js`](./setup-env.js): Jest setup file used by both suites. Loads `.env.test` and sets a test license for license-gated packages.

[`benchmarks`](./benchmarks) holds load scripts that aren't run by CI, such as the [Postgres event bus benchmark](./benchmarks/event-bus-postgres).

Integration tests of individual packages live in each package's own `integration-tests` directory and run with `yarn test:integration:packages`, not from here.

## Prerequisites

- PostgreSQL running and reachable with a user allowed to create databases. The test runner creates and drops its own databases.
- Built packages. The suites import the packages' build output, so run `yarn build` from the repo root first, and again after changing package source.

## Environment variables

Defaults are loaded from [`.env.test`](./.env.test). Variables already set in your shell take precedence.

| Variable | Description | Default |
| --- | --- | --- |
| `DB_HOST` | PostgreSQL host | `localhost` |
| `DB_PORT` | PostgreSQL port | `5432` |
| `DB_USERNAME` | PostgreSQL user | `postgres` |
| `DB_PASSWORD` | PostgreSQL password | empty |
| `LOG_LEVEL` | Medusa log level during tests | `error` |

## Running the tests

From the repo root, run a whole suite:

```bash
yarn test:integration:http
yarn test:integration:modules
```

Extra Jest flags are passed through, for example `yarn test:integration:http -- --shard=1/4`.

CI runs the same HTTP specs in three suites: regular, workflow v2, and bundled.
Only the workflow v2 suite enables the new engine. The bundled suite uses the
regular engine so failures can be compared directly with the regular suite.
From the repo root, build the HTTP apps once after building the workspace,
then select a shard or a spec. Rebuild when application code changes.

```bash
MEDUSA_FF_WORKFLOW_ENGINE_V2=false node integration-tests/http/bundle/build.js
MEDUSA_FF_WORKFLOW_ENGINE_V2=false node integration-tests/http/bundle/run.js --shard=1/4 --maxWorkers=2
MEDUSA_FF_WORKFLOW_ENGINE_V2=false node integration-tests/http/bundle/run.js modules/admin/modules.spec.ts
```

CI setup builds the main app and each `__fixtures__/*/medusa-config` app
once for all bundled shards. Include new optional modules in `http/bundle/build.js`
so suites can enable them at runtime. Jest selects the files. Each spec runs
in a fresh process because the bundle modifies Node's module loader.
The runner selects the bundle after applying the suite environment and
before loading configuration. The regular and workflow v2 suites use ordinary Jest.

To run a single file or directory, run Jest from the suite's directory:

```bash
cd integration-tests/http
yarn test:integration __tests__/product/admin/product-export.spec.ts
```
