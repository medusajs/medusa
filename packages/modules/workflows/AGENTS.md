# @medusajs/workflows

The Workflow Engine Module: runs Medusa workflows on `@medusajs/workflow-engine` and connects the engine to Medusa (container, context, grouped events, the admin's execution view). Registered by default as `Modules.WORKFLOW_ENGINE` (`"workflows"`). It replaces `@medusajs/workflow-engine-inmemory` and `@medusajs/workflow-engine-redis`; `defineConfig` swaps either for this module and logs a warning.

## Using this package

- Loaded by default through `defineConfig` (`@medusajs/medusa/workflows`). Options (`src/types/index.ts`): `store` (`"postgres"` when a database connection exists, else `"memory"`), `notifier` (`{ type: "redis", url }`), `pollIntervalMs`, `recovery`, `maxConcurrentRuns`, `shutdownGraceMs`, `instanceId`, `preparedStatements` (named prepared statements for the checkpoint and heartbeat pools, not for admin lists; off by default, and `defineConfig` turns it on for Medusa Cloud, whose Neon pooler supports protocol-level prepared statements).
- Workflows must be registered before they can run. The framework registers those exported from `src/workflows` of the app and its plugins, and core flows; others need `registerWorkflows([workflow])`.
- Resolve the module to drive long-running workflows:

```ts
import { Modules, TransactionHandlerType } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"

const workflowEngineService = container.resolve(Modules.WORKFLOW_ENGINE)

await workflowEngineService.setStepSuccess({
  idempotencyKey: {
    action: TransactionHandlerType.INVOKE,
    transactionId,
    stepId: "step-2",
    workflowId: "hello-world",
  },
  stepResponse: new StepResponse("Done!"),
})
```

### Service methods (`src/services/workflows-module.ts`)

`run`, `getRunningTransaction`, `setStepSuccess`, `setStepFailure`, `retryStep`, `cancel`, `subscribe`, `unsubscribe`, `registerWorkflows`, `unregisterWorkflows`, `listRegisteredWorkflows`, and `listWorkflowExecutions` / `listAndCountWorkflowExecutions` / `retrieveWorkflowExecution`, which return runs in the shape of the old `workflow_execution` rows.

### Data models (`src/models/`)

- The engine's tables: `workflow_run`, `workflow_step`, `workflow_timer`, `workflow_schedule`, `workflow_worker`, `workflow_outbox`.
- `workflow_execution` (`src/models/workflow-execution.ts`) has no table: it is the shape executions are listed and queried in, mapped from the run tables. It is not exported from `src/models`, so no migration creates it.
- On start, the module warns about unfinished executions left in the old engines' `workflow_execution` table (`src/loaders/check-legacy-executions.ts`).
- `defineConfig` replaces the old in-memory and Redis engine modules with this one and keeps only the Redis URL as the notifier. It warns separately when the old config had Redis client options (`redis.options` or `redis.redisOptions`, such as TLS), since the notifier connects without them.
- The engine warns once when its heartbeats see no live instance that dispatches (all in `server` mode) for a whole lease, and at boot when a `server` instance uses the memory store.
- No module links and no module events.

Docs: https://docs.medusajs.com/resources/infrastructure-modules/workflow-engine.md, https://docs.medusajs.com/learn/fundamentals/workflows/long-running-workflow.md, https://docs.medusajs.com/learn/fundamentals/workflows/store-executions.md

## Architecture

- `src/loaders/engine.ts`: creates the engine with the Postgres or memory store, the Redis notifier, recovery, and the outbox. The Postgres store uses its own pools (`src/loaders/engine-pool.ts`), opened when the engine needs a connection: one for checkpoints sized by `enginePoolSize(maxConcurrentRuns)` (one connection per 10 runs, 2 to 10), and one connection for heartbeats.
- `src/adapters/`: maps between the module's API and the engine (run options, results and errors, step calls, execution DTOs). `transaction-view.ts` presents an engine run as the transaction shape the module API and the admin expect.
- `src/services/run-locals.ts`: the per-run container steps resolve from, kept by run key in this process.
- `src/events/`: delivers run events to `subscribe` listeners and `events` callbacks in the transaction event shape, routes grouped events from the event bus to the engine's outbox, and releases groups of runs that are not stored.
- `src/middleware/`: gives module services resolved inside a step the run's context, and traces runs and steps.

## Development

```bash
cd packages/modules/workflows
yarn build
yarn test                       # unit tests, src/**/__tests__
yarn test:integration           # integration-tests/__tests__, once on Postgres, once with WORKFLOWS_TEST_STORE=memory
yarn migration:create           # after any change in src/models
```

- Integration tests need Postgres (`DB_*` env vars). Fixtures in `integration-tests/__fixtures__/` export their workflows, and each spec registers the ones it runs.

## Gotchas

- A workflow that is not registered cannot run: `run` throws a not-found error naming the workflow. With a build manifest, files listed as lazy are not imported at boot; the first `run`, `cancel`, or step call for that workflow loads its file and the files that register its hooks, then registers it. The service also gives the engine a workflow loader (`engine.setWorkflowLoader`), so timers and resumes of runs this process never started load the workflow and its hook files the same way, and timers of not-yet-loaded manifest workflows are claimed at once. A workflow registered on the engine directly is not loaded again, and one removed with `unregisterWorkflows` is not loaded back until `registerWorkflows` adds it.
- `store: "memory"` is for a single instance: runs are lost on restart, there is no crash recovery, and instances do not share work. The module ignores `notifier` and `recovery` with it.
- Grouped events are staged with the run and published only when the root run succeeds; a run started from a step gets its own event group unless the caller passes the parent's.
- The engine hard-deletes its rows, so these models skip the default `deleted_at` index. A step whose compensation input equals its output stores that payload once (`compensate_uses_output`).
- The Redis notifier's channels are prefixed per application: `notifierChannel` hashes the database host, port, name and schema (never credentials), so applications sharing a Redis do not claim each other's wakes. Instances of one application must use the same database settings to hear each other. Its Redis clients reconnect on their own; a lost connection is logged once as a warning until they reconnect, and polling covers the gap.
- The Redis notifier coalesces wakes and one worker claims each one. Other instances hear `runFinished` and `stepWaiting`. Step-by-step subscribers and run callbacks see intermediate steps for runs this process executes.
- Checkpoints use the engine pool and heartbeats a pool of one connection (both with a 2 second acquire timeout), so neither a busy application pool nor busy checkpoints can stall lease renewal. Step handlers and admin lists (`queryRuns`, through `PostgresStore`'s `queryClient`) use the application pool. The engine pools close after the engine shuts down.
