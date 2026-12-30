# @medusajs/utils

Runtime helpers shared by Medusa core, modules, and plugins: the module service factory, the data model DSL, module/link definitions, decorators, `MedusaError`, `defineConfig`, event name constants, and big-number math. Consumers get it as `@medusajs/framework/utils`.

## Using this package

Always import from `@medusajs/framework/utils` (it also loads the container type augmentation, so `container.resolve(Modules.X)` is typed).

Data model + service + module definition:

```ts
// src/modules/blog/models/post.ts
import { model } from "@medusajs/framework/utils"

const Post = model.define("post", {
  id: model.id().primaryKey(),
  title: model.text().searchable(),
  price: model.bigNumber(),
  status: model.enum(["draft", "published"]).default("draft"),
})

export default Post
```

```ts
// src/modules/blog/service.ts
import { MedusaService } from "@medusajs/framework/utils"
import Post from "./models/post"

class BlogModuleService extends MedusaService({ Post }) {}

export default BlogModuleService
```

```ts
// src/modules/blog/index.ts
import { Module } from "@medusajs/framework/utils"
import BlogModuleService from "./service"

export const BLOG_MODULE = "blog"

export default Module(BLOG_MODULE, { service: BlogModuleService })
```

```ts
// src/links/product-post.ts
import { defineLink } from "@medusajs/framework/utils"
import ProductModule from "@medusajs/medusa/product"
import BlogModule from "../modules/blog"

export default defineLink(ProductModule.linkable.product, {
  linkable: BlogModule.linkable.post,
  isList: true,
})
```

- `MedusaService({ Post })` generates `retrievePost`, `listPosts`, `listAndCountPosts`, `createPosts`, `updatePosts`, `deletePosts`, `softDeletePosts`, `restorePosts`. Names use the model key, pluralized; override with `{ Post: { dto, singular, plural } }`.
- Generated `update*` accepts `{ id, ...data }` objects or `{ selector, data }`.
- `defineLink` options: per side `linkable`, `isList`, `deleteCascade`, `filterable` (deprecated, only read by the Index Module), `field`; third arg `{ database: { table, idPrefix, extraColumns }, readOnly, pk }`.
- `ModuleProvider(Modules.FILE, { services: [MyProviderService] })` wraps provider packages; each service needs a static `identifier`.
- Other frequently used exports: `Modules`, `ContainerRegistrationKeys`, `MedusaError` (`MedusaError.Types.*`), `QueryContext`, `MathBN`/`BigNumber`, `promiseAll`, `generateEntityId`, `loadEnv`, `*WorkflowEvents` constants (`src/core-flows/events.ts`), `defineFileConfig`.
- Docs: https://docs.medusajs.com/learn/fundamentals/data-models.md, https://docs.medusajs.com/learn/fundamentals/modules/service-factory.md, https://docs.medusajs.com/resources/service-factory-reference.md, https://docs.medusajs.com/learn/fundamentals/module-links.md, https://docs.medusajs.com/learn/configurations/medusa-config.md

## Architecture

- `src/modules-sdk/`: `medusa-service.ts` (service factory), `medusa-internal-service.ts` (per-model CRUD service used inside modules), `module.ts` / `module-provider.ts`, `define-link.ts`, `definition.ts` (`Modules`, `MODULE_PACKAGE_NAMES`), `joiner-config-builder.ts`, `decorators/`, `migration-scripts/`.
- `src/dml/`: `entity-builder.ts` (`model`), `entity.ts` (`DmlEntity`: `.indexes()`, `.checks()`, `.cascades()`), `properties/`, `relations/`, `helpers/create-mikro-orm-entity.ts` (DML -> MikroORM entity).
- `src/common/define-config.ts`: `defineConfig` and the default module list (local vs. Medusa Cloud via `EXECUTION_CONTEXT=medusa-cloud`). `projectConfig.cloud` is read from `MEDUSA_CLOUD_*` env vars and `applyCloudOptionsToModules` passes it to the notification, payment, search, audit, and auth modules as `options.cloud` (user module options win). The `workflow_engine_v2` flag is read with `isWorkflowEngineV2Enabled` (`src/feature-flags/workflow-engine-v2.ts`): its env var first, then the config's `featureFlags` when passed (as `defineConfig` does, before the flags are loaded), else the loaded flags.
- `src/core-flows/events.ts`: event name constants emitted by core workflows.
- `src/dal/`: MikroORM repository factories and PostgreSQL helpers.
- `src/event-bus/index.ts`: `AbstractEventBusModuleService`, the base of the event bus providers. `subscribe(event, fn, { inProcess: true })` stores an in-process subscriber in `inProcessSubscribers_`, outside `eventToSubscribersMap`, so a provider never queues anything for it. A provider that sets `supportsInProcessSubscribers` calls `runInProcessSubscribers(messages)` when it emits ungrouped events and when it releases a group, never when it stages one; it starts each matching subscriber (the event's and `"*"`) once without waiting, and logs errors. Without the flag, `inProcess` is ignored and the subscriber is a regular one. A subscriber registered without a `subscriberId` gets a generated `<event>-<ulid>` id, marked `generatedId: true` on its descriptor. `listSubscribers()` returns every subscriber with its events and `source` (the app file or package it comes from, set by the framework's subscriber loader).
- `defineConfig` event bus on Medusa Cloud: `MEDUSA_CLOUD_EVENT_BUS` picks it (`postgres`, or `redis`; unset, Redis when `REDIS_URL` is set and local otherwise; an unknown value, or `redis` without `REDIS_URL`, warns and uses the default). A user's own `event_bus` still overrides it. With `MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE=redis` (unset by default; another value warns and drains nothing), `REDIS_URL` set and a resolved `event_bus` that isn't the Redis one, it adds `event_bus_redis_drain`, the Redis event bus with `drainOnly`, unless the config sets that key. `@medusajs/medusa/event-bus-postgres` registers without a key through `POSTGRES_EVENT_BUS_MODULE_PACKAGE_NAME` in `REVERSED_MODULE_PACKAGE_NAMES`; `cloudEventBus` reads it inside the function, since `define-config.ts` and `modules-sdk` import each other and a module-level constant is still undefined.
- `src/event-bus/grouping-event-bus.ts`: `withEventGrouping`, which the modules SDK wraps the event bus with when the `workflow_engine_v2` flag is on, so the workflows module can stage a run's grouped events (`SET_EVENT_GROUP_ROUTER`). Its emits and releases run inside `deliverEvents`, so code a bus calls back from them (local event bus subscribers) can tell, with `isDeliveringEvents`, that it is not the emitting step's own code.
- `src/distributed-dispatcher/`: building blocks for workers that claim due Postgres rows under a lease (claim SQL, polling loop, notifiers, periodic tasks), shared by the workflow engine and the Postgres event bus. Exported only as `@medusajs/utils/distributed-dispatcher`, not from the index. See its `AGENTS.md`.
- `src/modules-sdk/dispatcher-pool.ts`: the dispatchers' dedicated Postgres pool. `createDispatcherPool` opens one from the project config's database URL, or else from the options `createPgConnection` kept on the shared connection (`pgConnectionOptionsSymbol`); a connection it didn't open gets no pool. `acquireDispatcherPool` shares one per database in the process between callers with the same URL (credentials included), schema and driver options, and grows it to the largest `max` requested; driver options holding a function (`dynamicPassword`) get an unshared pool; a `database` option names the database directly, as for a module's own. `databaseChannel` names a notifier channel prefix after the database, without credentials.

## Development

```bash
yarn build
yarn test                                   # unit tests, excludes integration-tests/
yarn test src/dml/__tests__/entity-builder.spec.ts
yarn test:integration                       # src/**/integration-tests/__tests__/*.spec.ts, needs Postgres
```

- Integration tests (`src/dml/`, `src/migrations/`, `src/pg/` `integration-tests/`) connect with `DB_HOST` (default `localhost`), `DB_USERNAME`, `DB_PASSWORD`.
- Changing event constants in `src/core-flows/events.ts` or exported TSDoc affects generated reference docs; use the `writing-tsdocs` skill for TSDoc.

## Gotchas

- `created_at`, `updated_at`, `deleted_at` are added to every DML model; declaring them throws `Cannot define field(s) ... as they are implicitly defined on every model`.
- `model.bigNumber()` also creates a `raw_<field>` JSON column; keep it in mind when writing raw queries or migrations.
- `model.define({ name, tableName })` throws if `tableName` is missing; a `"schema.table"` name sets a Postgres schema.
- Cascading delete from a `belongsTo` side throws `Child to parent cascades are not allowed`.
- Generated service methods are wrapped with `@MedusaContext`, `@EmitEvents`, `@InjectManager` in that exact order (comment in `medusa-service.ts`). If you override one, re-apply `@InjectManager()` and `@MedusaContext()` yourself.
- `@NormalizeUpdateArgs()` goes above `@InjectManager()` on `update*` overrides that take `(idOrSelector, data)`, so they also accept `{ id, ...data }`, `{ selector, data }`, and arrays of either. Handle the array case in the method with `normalizeBulkUpdateInput`.
- `@InjectManager` / `@InjectTransactionManager` throw unless a parameter is flagged with `@MedusaContext()`, and they read the manager from `this.baseRepository_` by default.
- `MedusaService` wires mutation-event subscribers only into container entries whose key ends in `Service` (internal services are registered as `<lowerCamelModel>Service`).
- With a Medusa OIDC token (`MEDUSA_OIDC_TOKEN_FILE` or `MEDUSA_OIDC_TOKEN` set), `defineConfig` defaults the search endpoint to `https://search.medusajs.cloud`, the payments endpoint to `https://pay.medusajs.cloud` and the payment accounts to `default`. Those hostnames route by the token's region. The `MEDUSA_CLOUD_*` variables still win, so staging sets its own hostnames. Without a token nothing changes.
- Licensed modules (RBAC, audit) throw at boot without a license that covers them, so `defineConfig` never adds one unconditionally. The RBAC Module is a Cloud default only when `EXECUTION_CONTEXT=medusa-cloud` and `loadLicense()` covers `rbac`. The Audit Module is a Cloud default only when `EXECUTION_CONTEXT=medusa-cloud`, `MEDUSA_CLOUD_AUDIT_ENDPOINT` is set (with the environment handle when the Cloud API key is set; without a key the provider sends a Medusa OIDC token), and `loadLicense()` (env-based, it does not see a license registered in the container by `setTestLicense`) covers `audit`. Self-hosted, both are opt-in, and the Audit Module stores audit logs in the application's database by itself.
- `readOnly: true` links require `linkable` and `field` on the left side and reject `filterable`.
- Adding a core module requires updating `Modules` and `MODULE_PACKAGE_NAMES` here, the `ModuleImplementations` augmentation in `packages/core/framework/src/types/container.ts`, and the re-export under `packages/medusa/src/modules/`.
- Build manifest (`src/common/build-manifest.ts`): a build step installs facts about the app with `setBuildManifest`; with none set, nothing changes. The framework then registers routes, middlewares, subscribers, workflows and modules from the manifest and loads each on first use. Every such load goes through `deferredLoad` / `deferredLoadSync` (`deferred-load.ts`), which rethrows failures as `DeferredLoadError` (kind, target, hint, `cause`), logs the first one per target in full as a `deferred_load_failed` JSON line, and never reaches HTTP clients (the error handler answers a generic 500). Wrap only the load, not the execution of what was loaded. `checkDeferredLoads` (`check-deferred-loads.ts`) loads every deferred file once and collects the failures, including a route or subscriber file that doesn't export what the manifest records for it (`mismatch: true` on the failure); the bundle's `check` command uses it (it evaluates the files; defining a workflow does not schedule it). `loadDeferredFilesOnce(workflowId)` is the safety net for a workflow id the manifest can't tie to its file (e.g. a helper building the id at runtime): it loads every file the manifest still defers, once per process (state on `globalThis`, reset by `setBuildManifest`), logs one warning, and skips files that fail. Call it only when a workflow is about to be used, never while one is being defined.
- `setModuleLoader` (`dynamic-import.ts`) lets a bundled build take over `dynamicImport` for files it claims; with none set, `dynamicImport` is a plain `require`.
- `lazyModules` are matched by module key only: the build must see the same module configuration as the running app.
- A lazy module's data models aren't defined until it loads, so the manifest's `translatableEntities` (collected at build time) are included by `DmlEntity.getTranslatableEntities()` for entities not registered yet.
