# @medusajs/medusa

The main Medusa application package: every built-in Admin/Store/Auth API route, core subscribers, the server loaders, the `medusa` CLI command implementations, and thin re-export entry points for every commerce/infrastructure module and provider. A Medusa app depends on it and extends it with its own `src/api`, `src/subscribers`, `src/jobs`, etc.

## Using this package

### Entry points (`package.json` `exports`)

- `@medusajs/medusa/<module>`: module/provider wrappers in `src/modules/*.ts`, used as `resolve` in `medusa-config.ts`. These are the defaults in `MODULE_PACKAGE_NAMES` (`packages/core/utils/src/modules-sdk/definition.ts`). Note `@medusajs/medusa/index-module` (Index Module, deprecated) and `@medusajs/medusa/link-modules`.

```ts
modules: [
  {
    resolve: "@medusajs/medusa/file",
    options: {
      providers: [
        { resolve: "@medusajs/medusa/file-s3", id: "s3", options: {/* ... */} },
      ],
    },
  },
]
```

- `@medusajs/medusa/core-flows`: re-export of `@medusajs/core-flows`.
- `@medusajs/medusa/api/*`: route internals apps may reuse, e.g. `createFindParams` from `@medusajs/medusa/api/utils/validators`.
- `@medusajs/medusa`: `registerOtel` (for `instrumentation.ts`), `defineMiddlewares`, `authenticate`/`errorHandler` middlewares, `SubscriberArgs`/`SubscriberConfig` types, `Commands`.
- `@medusajs/medusa/commands/<name>`, `/loaders/*`, `/subscribers/*`, `/feature-flags/*`: used by `@medusajs/cli` and `@medusajs/test-utils`, not by apps.
- App code should import framework APIs (`MedusaRequest`, `validateAndTransformQuery`, `allowFields`, `defineMiddlewares`) from `@medusajs/framework/http`, not from this package.

### Extending the built-in API

- File-based routes: `src/api/<path>/route.ts` exporting `GET`/`POST`/`DELETE`/... ; `[param]` folders become `:param`.
- All middlewares live in one `src/api/middlewares.ts` (`defineMiddlewares({ routes: [...] })`). App middlewares are added to core routes; core middlewares can't be removed or replaced.
- `/admin/*` routes require an authenticated `user` (bearer, session, api-key); `/store/*` routes require a publishable API key and accept an optional `customer`. Opt out per route file with `export const AUTHENTICATE = false` (core example: `src/api/admin/invites/accept/route.ts`); `export const CORS = false` skips CORS.
- A route file at the same path as a core route replaces it (core routes load first, later registrations override). Prefer workflow hooks, `additional_data` (`additionalDataValidator` in middlewares), or a new route instead.
- Store routes only return fields in their `allowed` list; others in `?fields=` are silently dropped. To expose a linked model through a core store route, add a global middleware:

```ts
import { allowFields, defineMiddlewares } from "@medusajs/framework/http"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/products",
      middlewares: [allowFields("brand.id", "brand.name")],
    },
  ],
})
```

- Docs: https://docs.medusajs.com/learn/fundamentals/api-routes.md, https://docs.medusajs.com/learn/fundamentals/api-routes/middlewares.md, https://docs.medusajs.com/learn/fundamentals/api-routes/allowed-fields.md, https://docs.medusajs.com/learn/fundamentals/api-routes/protected-routes.md, https://docs.medusajs.com/learn/fundamentals/api-routes/override.md, https://docs.medusajs.com/learn/fundamentals/api-routes/additional-data.md, https://docs.medusajs.com/learn/debugging-and-testing/instrumentation.md, https://docs.medusajs.com/resources/medusa-cli.md

## Architecture

- `src/api/{admin,store,auth,hooks,cloud}/<resource>/`: per resource, `route.ts` (+ nested `[id]/route.ts`), `middlewares.ts` (exports e.g. `adminProductRoutesMiddlewares: MiddlewareRoute[]`), `validators.ts` (Zod via `@medusajs/framework/zod`), `query-config.ts` (`defaults`, `allowed`, `isList`, `defaultLimit`), optional `helpers.ts`.
- `src/api/middlewares.ts` spreads every resource's middleware array into one `defineMiddlewares([...])`. `src/api/__tests__/middlewares.spec.ts` fails if any array is spread twice.
- Route handlers stay thin: run a workflow from `@medusajs/core-flows`, then re-read with `refetchEntity`/`refetchEntities` (`@medusajs/framework/http`) using `req.queryConfig.fields`.
- Admin RBAC: middleware entries guard routes with `authorize([{ resource, operation: PolicyOperation.read }])` from `@medusajs/framework/http`, and `authorizeIfNecessary(predicate, policies)` when a check only applies to some requests (e.g. `campaign:create` when `POST /admin/promotions` creates a campaign inline); routes whose resource is only known at request time use `filterReadableEntities` from `src/api/admin/utils/`. Admin-wide operations have their own policy (`search_index`, `search_index_sync:create` to reindex, `index_engine`, and `view_configuration` / `layout_configuration`, which only guard the system defaults that apply to every user). The one core route that requires `*:*` is `POST /admin/workflows-executions/:workflow_id/run`, since it runs any registered workflow and would bypass every other guard; `GET /rbac/me/permissions` returns `*:*` to its holders so clients can guard by it. `GET`/`POST /admin/users/me` are deliberately unguarded so every user can read and update its own profile without `user:read`/`user:update`. Core resources (`CORE_POLICY_RESOURCES`) get one policy per operation, synced by the RBAC module's `core-policies` loader. Apps and plugins augment `PolicyResourceRegistry` and create their own policies with `createRbacPoliciesWorkflow` + `buildPolicies`, typically from a migration script disabled while RBAC isn't installed (see the loyalty plugin's `create-loyalty-rbac-policies.ts`). Policies are only enforced when RBAC is enabled.
- Audit logs: when the Audit Module is installed, admin, RBAC, and auth mutations are recorded by the framework's audit middleware with a default action (`product.create`, `order.cancel`) and resource (the segment before the last path param and that param, or for a create the segment after `/admin` and the ID in the response). Middleware entries set `audit` only where that default is wrong or a readable action matters, with helpers in `src/api/utils/audit.ts`: batch routes use `batchAuditResource`, and `createdAuditResource` / `paramAuditResource` cover responses and params the default can't deduce (e.g. `POST /admin/invites/accept` creating a user). `requestData` keeps only non-sensitive fields (e.g. refund `amount`); never return a whole body. `POST /auth/token/refresh` and `POST /auth/session` are opted out (`audit: false`), and logins (`POST /auth/:actor_type/:auth_provider`, and `GET`/`POST` of its `/callback`) are recorded as `auth.authenticate` by an `anonymous` actor (the routes don't set `req.auth_context`), with who logged in in `metadata` (`logged_in_actor_type`, `logged_in_actor_id`, `auth_identity_id`), read from the issued token by `loginAuditMetadata` in `src/api/auth/utils/login-audit-metadata.ts`. `GET /admin/audit-logs` and `/admin/audit-logs/:id` (`audit_log:read`, `audit: false`) read through `IAuditModuleService` and are disabled with `defineFileConfig` when the module isn't installed.
- `src/loaders/index.ts`: feature flags (app first, then `src/feature-flags`) and config, container, links, modules (`MedusaAppLoader`), workflows, subscribers, jobs, then entry points: `loaders/api.ts` (`ApiLoader` over this package's `src/api` plus each plugin's and the app's `api` dir) and `loaders/admin.ts`, and finally `createDefaultsWorkflow`.
- `src/subscribers/`: `payment-webhook.ts` (handles `PaymentWebhookEvents.WebhookReceived`, emitted by `src/api/hooks/payment/[provider]/route.ts` after confirming the provider is configured; emits `PaymentEvents.WEBHOOK_FAILED` and rethrows when processing fails), `configurable-notifications.ts`, `search-ingestion.ts`. `src/jobs/` is currently empty.
- `src/commands/`: `develop`, `start`, `build`, `exec`, `user`, `lint`, `bundle-analyze`, `mcloud`, `db/*` (`migrate`, `rollback`, `generate`, `setup`, `create`, `sync-links`, `run-scripts`, `migrate-search`), `plugin/*`. `@medusajs/cli` resolves them via `@medusajs/medusa/commands/<command>`.
- `src/migration-scripts/`: one-off data migrations run by `medusa db:migrate` (unless `skipScripts`) via `commands/db/run-scripts.ts`, alongside each plugin's `migration-scripts` dir.
- `src/modules/<name>.ts`: `export *` + default from the module package, plus `export const discoveryPath = require.resolve("<pkg>")`.

## Development

- `yarn build`, `yarn watch`, `yarn test` (unit tests under `src`, excluding `integration-tests`), `yarn test:integration` (`src/**/integration-tests/__tests__`, currently `src/commands/plugin/db`).
- Single unit test: `../../node_modules/.bin/jest src/api/__tests__/middlewares.spec.ts`.
- API route behavior is tested in `integration-tests/http/__tests__/<resource>/{admin,store}/*.spec.ts` with `medusaIntegrationTestRunner` (needs Postgres). The suite loads packages from `dist`, so rebuild what you changed first (`yarn workspace @medusajs/medusa build`), then from `integration-tests/http`: `yarn build && yarn test:integration __tests__/product/admin/product.spec.ts`.
- New or changed route: add the HTTP request/response types in `packages/core/types/src/http/<resource>/`, the JS SDK method in `packages/core/js-sdk/src/{admin,store}/`, and TSDoc/OAS per `www/apps/api-reference/CLAUDE.md`.
- New store route: define `defaults` + `allowed` in its `query-config.ts` with `buildAllowedFields()` / `prefixAllowedFields()` from `src/api/store/utils/allowed-fields.ts`. List nested fields explicitly (`variants.sku`), not whole relations.
- New module/provider package: add it to `dependencies` and add `src/modules/<name>.ts` following the existing pattern (including `discoveryPath`).

## Gotchas

- `medusa build --bundle` warns once per specifier when an observed CommonJS `require.resolve` differs from the first recorded file. The first path is kept. Detection uses Node's loader frames; interposed resolver hooks and runtime-only calls can go undetected. Distinct static imports alone don't warn.
- `discoveryPath` is load-bearing: the module loader (`packages/core/modules-sdk/src/loaders/utils/load-internal.ts`) imports it to find the real package for migrations and models. Omitting it breaks module discovery through the re-export.
- `buildAllowedFields` strips leading `*` and trailing `.*` from defaults, so `*variants` in `defaults` allows `variants`, not `variants.*`.
- Store `query-config.ts` files may set `storeRelationsLimit` per route (e.g. `4` for products); a lower route value overrides `http.storeRelationsLimit` from `medusa-config`, and exceeding it is a `400`, not a silent drop.
- On `SIGTERM`/`SIGINT`, `medusa start` closes the HTTP server, runs the modules' shutdown hooks (the Redis event bus waits for the events it's processing), then shuts down the OpenTelemetry SDK that `registerOtel` started (`shutdownOtel`). An app's `instrumentation.ts` shouldn't add its own signal handler that calls `process.exit`: it ends the process before in-flight work finishes.
- `workerMode: "worker"` skips loading API routes and the admin; scheduled jobs only load in `worker` or `shared` mode. Subscribers always load but only a worker/shared instance processes events.
- Admin routes never return an order transfer's acceptance token (`details.token` on `TRANSFER_CUSTOMER` actions): `GET /admin/orders/:id/changes`, `GET /admin/orders/:id/preview` and `POST /admin/order-changes/:id` strip it with `stripOrderTransferTokens` (`src/api/admin/utils/`). A notification subscriber for `order.transfer_requested` reads it with Query or the Order Module instead. New admin routes returning order change actions must strip it too.
- `loaders/api.ts` replaces Express' `req.query` parsing with `qs.parse(..., { arrayLimit: Infinity })` to work around an Express bug; don't rely on Express' default query parsing in core routes.
- Product list routes (`src/api/{admin,store}/products/route.ts`) filter across modules with `query.graph` (`applyCrossModuleFilter` from `@medusajs/framework/http`), not the Index Module. When `MEDUSA_FF_INDEX_ENGINE` is on they still return the deprecated `estimate_count` (equal to `count`), to be removed in the next minor.
- Store routes that expose products as a relation (collections, categories, tags, types) pass `publishedProductsContext()` to `query.graph` and then prune the expanded `products` with `filterProductsBySalesChannels` (`src/api/store/utils/`), so only published products in the publishable key's sales channels are returned. A key without sales channels gets no expanded products. New store routes that expand products through another entity must do both.
- `GET /store/products` and `/store/products/:id` prune `variants.inventory_items.inventory.location_levels` to stock locations linked to the request's sales channels (`filterVariantsLocationLevelsBySalesChannel` in `src/api/store/products/helpers.ts`). Other store routes that expand products don't run it.
- With a build manifest, boot imports only `@medusajs/core-flows/defaults`; without one it imports the package root, which defines every core workflow, as the legacy engines' worker processes need to resume runs by id. For an engine that takes registrations (`workflow_engine_v2`), `registerCoreWorkflows` (`src/loaders/helpers/register-core-workflows.ts`) imports the root and registers every core workflow, unless the manifest records them: then the engine loads and registers each one on first use. Deferred-load failures go to the app logger when a manifest is set.
- `medusa build --bundle` (or `MEDUSA_BUILD_BUNDLE=true`) compiles the app, then bundles the backend into one file (the bundler lives in `@medusajs/bundler`, a dependency of this package that is only loaded when bundling; `@medusajs/medusa` keeps the collection pass, `commands/utils/bundle/collect*.ts`, and hands it over as the `collect` option), `medusa-bundle.main.js`, with the launcher `medusa-bundle.js` (and a small `node_modules` of the traced files it loads from disk) from a build manifest collected by booting the compiled app without a database, so the build must see the same module configuration the app runs with (modules only enabled at run time are not bundled). Of the `@medusajs/medusa/<name>` module and provider entries, the bundle keeps the ones the collection pass loaded, the ones the configuration names, and the ones `defineConfig` selects by environment (Redis and in-memory variants); loading any other fails with a message saying to enable it at build time. The `build`, `develop`, `lint`, `bundle:analyze` and `plugin:*` commands are compiled in as stubs. `medusa start` and `medusa db:migrate*` hand over to the bundle when it is present and the flags are ones its launcher knows (the launcher in `@medusajs/bundler`'s `src/runtime/launcher.ts`, `bundle-flags.js` in `@medusajs/cli`; keep both tables in sync).
- The collection pass also scans the compiled `medusa-config.js` source (`static-config-resolves.ts`, `findLiteralResolves`) for `resolve` properties with a string literal value and bundles each one that resolves from the config's folder, as if the evaluated configuration named it. That covers providers a configuration enables only when an environment variable is set (`...(process.env.STRIPE_API_KEY ? [{ resolve: "@medusajs/medusa/payment-stripe" }] : [])`), which the build's environment may leave out. Relative paths and non-literal values are ignored, and nothing is evaluated.
- The collection pass runs in its own process (`src/commands/utils/bundle/collect.ts` forks `collect-runner.js`). It is started with the loaders the CLI registers before running an application (`ts-node` and `tsconfig-paths`, see `cli.js` in `@medusajs/cli`), found by `cliLoaders`: an application can depend on them at run time, e.g. a workspace package whose `main` is a TypeScript file or that is compiled to ES module syntax without being declared a module. Without them the pass can't load such an application's configuration. The bundle itself needs neither: esbuild compiles those files in.
- The collection pass (`commands/utils/bundle/collect-runner.ts`) boots the config and modules schema-only, then **reads** the resource files instead of loading them: `resource-reader.ts` (with `source-reader.ts`) parses the compiled JavaScript with the project's TypeScript (`loadTypeScript`, a dev dependency of the project, not of this package) and never runs a file's top-level code. It describes:
  - route files (`route.js`): the exported HTTP methods that are functions, `AUTHENTICATE` and `CORS`;
  - subscriber files: the `config` (plain data written out in the file, constants followed across files) and the handler's `name`;
  - workflows (`createWorkflow` calls in `@medusajs/core-flows`'s `dist` and each plugin's and the app's folder): the id, the defining file and whether it is scheduled;
  - hook registrations (`<workflow>.hooks.<name>(...)`), tied to the workflow by its exported name.
    Workflows and hooks registered while the modules load are still recorded at run time, as before.
- What loads at boot instead (listed in `unreadable` of the collected output, and in `kept`): every `middlewares.js`; files with `defineFileConfig`; and files the reader can't describe, with the reason: a handler wrapped in a call (`wrap(handler)`), a computed `AUTHENTICATE`/`CORS`, a subscriber `config` that isn't written out (e.g. an event constant from a package that isn't a plain literal) or a handler whose name can't be told (`exports.default = async function () {}`), a workflow id or hook target that can't be read, a file that imports (even transitively, through relative imports) a file creating workflows with ids only known at run time, exports set in a way the reader doesn't follow at the top level (`Object.assign(exports, ...)`, `exports[name] = ...`, an assignment inside an `if`), a syntax error, ES module syntax or `module.exports =`.
- `node medusa-bundle.js check` (`src/commands/check-bundle.ts`, compiled into the bundle) is the bundle's load check: it loads everything the manifest deferred (route, middleware, subscriber, workflow and hook files, through the bundle's own tables, and the lazy modules' code schema-only, without running their loaders) compares what each route and subscriber file exports with what the manifest records for it (a route's methods, `AUTHENTICATE` and `CORS`; a subscriber's `config`; reported as "The build manifest is wrong about ..."), and verifies the packages copied into `node_modules` (listed in `medusa-bundle.packages.json`) are on disk, needing no database or network. Exit 1 with one line per failure; `medusa build --bundle --check-bundle` runs it on the fresh output (child process) and fails the build when it fails; without `--check-bundle` the build does not run it. It does not cover requires made inside functions at run time, files read from disk, or module loaders.
- `bundle.include` in `medusa-config` (globs relative to the project root, no `..`) lists extra files for a bundled build, for files the app reads through a path computed at run time. The collection pass reads it from the loaded config and returns it as `Collected.include`; `@medusajs/bundler` copies the matches (`src/include.ts`). Ignored without `--bundle`. In the bundle, a failed read (`readFile*`, `open*`, `createReadStream`) of a missing file inside the output folder or a bundled package's folder gets a hint in its message saying to add it to `bundle.include`.
- `bundle.external` in `medusa-config` (package names, not paths or subpaths) lists packages a bundled build never compiles in, for ones that break when bundled (e.g. `lightningcss`, which requires its platform package by a computed name). The collection pass returns it as `Collected.external`; `@medusajs/bundler` copies each package whole, with its installed dependencies, next to the bundle and loads it from disk (`src/external.ts`). A name that isn't installed warns and is skipped. Ignored without `--bundle`.
