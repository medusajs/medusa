# @medusajs/workflows

The Workflow Engine Module: runs Medusa workflows on `@medusajs/workflow-engine` and connects the engine to Medusa (container, context, grouped events, the admin's execution view). Registered as `Modules.WORKFLOW_ENGINE` (`"workflows"`) when the `workflow_engine_v2` feature flag is on. It then replaces `@medusajs/workflow-engine-inmemory` and `@medusajs/workflow-engine-redis`; `defineConfig` swaps either for this module and logs a warning.

## Using this package

- Loaded through `defineConfig` (`@medusajs/medusa/workflows`) when the `workflow_engine_v2` flag is on. Options (`src/types/index.ts`): `store` (`"postgres"` when a database connection exists, else `"memory"`), `notifier` (`{ type: "redis", url }`), `pollIntervalMs`, `fallbackPollIntervalMs`, `handlePollIntervalMs`, `quietWhenIdle`, `recovery`, `maxConcurrentRuns`, `shutdownGraceMs`, `instanceId`, `preparedStatements` (named prepared statements for the checkpoint and heartbeat pools, not for admin lists; off by default, and `defineConfig` turns it on for Medusa Cloud, whose Neon pooler supports protocol-level prepared statements).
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

`run`, `getRunningTransaction`, `setStepSuccess`, `setStepFailure`, `retryStep`, `retryCompensation` (reverts again the steps of a failed run that couldn't be reverted), `cancel`, `subscribe`, `unsubscribe`, `registerWorkflows`, `unregisterWorkflows`, `listRegisteredWorkflows`, `listWorkflowJobs` (the workflows with a schedule, and when each runs next and ran last), and `listWorkflowExecutions` / `listAndCountWorkflowExecutions` / `retrieveWorkflowExecution`, which return runs in the shape of the old `workflow_execution` rows.

### Data models (`src/models/`)

- The engine's tables: `workflow_run`, `workflow_step`, `workflow_timer`, `workflow_schedule`, `workflow_worker`, `workflow_outbox`.
- `workflow_execution` (`src/joiner-config.ts`) has no table: it is the shape executions are listed and queried in, mapped from the run tables. It lives outside `src/models`, so the module loader does not load it as an entity and no migration creates it.
- On start, the module warns about unfinished executions left in the old engines' `workflow_execution` table (`src/loaders/check-legacy-executions.ts`).
- `defineConfig` replaces the old in-memory and Redis engine modules with this one and keeps only the Redis URL as the notifier. It warns separately when the old config had Redis client options (`redis.options` or `redis.redisOptions`, such as TLS), since the notifier connects without them.
- The engine warns once when its heartbeats see no live instance that dispatches (all in `server` mode) for a whole lease, and at boot when a `server` instance uses the memory store.
- No module links and no module events.

Docs: https://docs.medusajs.com/resources/infrastructure-modules/workflow-engine.md, https://docs.medusajs.com/learn/fundamentals/workflows/long-running-workflow.md, https://docs.medusajs.com/learn/fundamentals/workflows/store-executions.md

## Architecture

- `src/loaders/engine.ts`: creates the engine with the Postgres or memory store, the Redis notifier, recovery, and the outbox. The Postgres store uses its own pools (`src/loaders/engine-pool.ts`, built on `ModulesSdkUtils.createDispatcherPool` and `acquireDispatcherPool`), opened when the engine needs a connection: one for checkpoints sized by `enginePoolSize(maxConcurrentRuns)` (one connection per 10 runs, 2 to 10), and one connection for heartbeats.
- `src/adapters/`: maps between the module's API and the engine (run options, results and errors, step calls, execution DTOs). `transaction-view.ts` presents an engine run as the transaction shape the module API and the admin expect.
- `src/services/run-locals.ts`: the container steps resolve from. A run keeps the container it was started with only while the engine holds its locals; a run the engine continues without them (after it parked on a timer, or on another instance) gets the shared container, or the container a step completion call passes.
- `src/events/`: delivers run events to `subscribe` listeners and `events` callbacks in the transaction event shape (their `errors[].error` are the stored plain objects, as with the old engines, so they keep `message` and `stack` in JSON), routes grouped events from the event bus to the engine's outbox, and releases groups of runs that are not stored. The event bus can take a group router only with the `workflow_engine_v2` flag on: only then does the modules SDK wrap it with `withEventGrouping` (`@medusajs/utils`).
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
- `setupTests.js` turns the `workflow_engine_v2` flag on for every test, as the module only runs with it on.

## Gotchas

- A workflow that is not registered cannot run: `run` throws a not-found error naming the workflow. With a build manifest, files listed as lazy are not imported at boot; the first `run`, `cancel`, or step call for that workflow loads its file and the files that register its hooks, then registers it. The service also gives the engine a workflow loader (`engine.setWorkflowLoader`), so timers and resumes of runs this process never started load the workflow and its hook files the same way, and timers of not-yet-loaded manifest workflows are claimed at once. A workflow registered on the engine directly is not loaded again, and one removed with `unregisterWorkflows` is not loaded back until `registerWorkflows` adds it.
- `store: "memory"` is for a single instance: runs are lost on restart, there is no crash recovery, and instances do not share work. The module ignores `notifier` and `recovery` with it.
- Grouped events are staged with the run and published only when the root run succeeds; a run started from a step gets its own event group unless the caller passes the parent's.
- A run started inside a step is linked to it as a child. Subscribers of events a step emits or releases (the local event bus calls them in the step's async context) are not: the grouping event bus marks its deliveries (`deliverEvents` / `isDeliveringEvents` in `@medusajs/utils`), and `run` ignores the step's scope during one. Steps run outside any delivery, so a subscriber's workflow still links the runs its own steps start.
- `setStepFailure` fails the step with an `Error` response as is, a string or a `StepResponse` as the message, an object with a string `message` as an `Error` carrying its properties (as the old engines kept it), and any other value as `Error("Step failed")` with the value under `response`.
- The engine hard-deletes its rows, so these models skip the default `deleted_at` index. A step whose compensation input equals its output stores that payload once (`compensate_uses_output`).
- The Redis notifier's channels are prefixed per application: `notifierChannel` hashes the database host, port, name and schema (never credentials), so applications sharing a Redis do not claim each other's wakes. Instances of one application must use the same database settings to hear each other. Its Redis clients reconnect on their own; a lost connection is logged once as a warning until they reconnect, and polling covers the gap: with `fallbackPollIntervalMs` set, the engine polls at that interval while the subscriber is not connected, and it checks for due work once when the connection changes. The notifier and its two clients are shared by everything in the process that uses the same Redis URL and channel (`acquireRedisNotifier` from `@medusajs/framework/utils/distributed-dispatcher`), such as the Postgres event bus, which wakes its own target on the engine's channel; each user's lost-connection callback is called, and the last user to shut down disconnects them.
- The Redis notifier coalesces wakes and one worker claims each one. Other instances hear `runFinished` and `stepWaiting`, with ids only: when a run that finished elsewhere has subscribers or callbacks here, the module loads it to give them its result and errors. Step-by-step subscribers and run callbacks see intermediate steps for runs this process executes.
- `quietWhenIdle` is for databases that suspend when unused (Medusa Cloud's Neon on small plans). Every engine statement goes through `PostgresStore`, which reports it (`onActivity`), so retention and schedule upkeep skip their turn when the database had no other statement in the last minute instead of waking it. It only quiets the database together with `recovery: false` (heartbeats run every 5 seconds) and a long `pollIntervalMs`; keep `handlePollIntervalMs` short then, or a caller waiting on another instance's run falls back to the long poll when a `runFinished` message is lost.
- Checkpoints use the engine pool and heartbeats a pool of one connection, so neither a busy application pool nor busy checkpoints can stall lease renewal. Their acquire timeout is 2 seconds plus the connect timeout (`connectionTimeoutMillis`, 5 seconds by default), since the pool's acquire timeout also covers opening a connection, which an idle pool (`min: 0`) has to do first. Step handlers and admin lists (`queryRuns`, through `PostgresStore`'s `queryClient`) use the application pool. The engine pools close after the engine shuts down. The checkpoint pool is shared by the dispatchers of the process on the same database with the same credentials and driver options, such as the Postgres event bus's (`acquireDispatcherPool`): it grows to the largest size any of them asks for, and the last one to shut down destroys it.
