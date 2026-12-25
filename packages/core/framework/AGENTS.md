# @medusajs/framework

The umbrella package every Medusa application, plugin, and module imports from. It re-exports the core packages (`types`, `utils`, `workflows-sdk`, `modules-sdk`) under subpaths and owns the runtime loaders (config, HTTP, subscribers, jobs, links, workflows, database) that `@medusajs/medusa` runs at boot.

## Using this package

Import from the subpaths below, not from the underlying packages (`@medusajs/utils`, `@medusajs/types`, ...):

| Subpath | What you get |
| --- | --- |
| `@medusajs/framework/utils` | `defineConfig`, `Modules`, `ContainerRegistrationKeys`, `model`, `MedusaService`, `Module`, `ModuleProvider`, `defineLink`, `MedusaError`, `QueryContext` (re-export of `@medusajs/utils`) |
| `@medusajs/framework/utils/distributed-dispatcher` | Internal: the lease-based worker building blocks the workflow engine and the Postgres event bus share (re-export of `@medusajs/utils/distributed-dispatcher`) |
| `@medusajs/framework/types` | All TS types: `MedusaContainer`, `I<Name>ModuleService`, `HttpTypes`, `ConfigModule` (re-export of `@medusajs/types`) |
| `@medusajs/framework/workflows-sdk` | `createWorkflow`, `createStep`, `StepResponse`, `WorkflowResponse`, `transform`, `when` |
| `@medusajs/framework/http` | `MedusaRequest`, `AuthenticatedMedusaRequest`, `MedusaResponse`, `defineMiddlewares`, `authenticate`, `validateAndTransformBody`, `validateAndTransformQuery`, `AuditRouteConfig` |
| `@medusajs/framework/subscribers` | `SubscriberArgs`, `SubscriberConfig` |
| `@medusajs/framework/zod`, `/awilix`, `/pg`, `/mikro-orm/*`, `/opentelemetry/*` | Pinned third-party deps (via `@medusajs/deps`); use these instead of installing your own copy |
| `@medusajs/framework/config`, `/database`, `/links`, `/jobs`, `/workflows`, `/migrations` | Loaders used by `@medusajs/medusa`; rarely needed in app code |

`medusa-config.ts`:

```ts
import { defineConfig, loadEnv } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
  },
  modules: [{ resolve: "./src/modules/blog" }],
})
```

`src/api/middlewares.ts` (file name is fixed: `middlewares`):

```ts
import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { PostCreateSchema } from "./admin/posts/validators"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/custom/posts",
      methods: ["POST"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        validateAndTransformBody(PostCreateSchema),
      ],
    },
  ],
})
```

- A middleware route's `audit` setting controls how matching requests are recorded when the Audit Module (`@medusajs/medusa/audit`) is installed. `POST`/`PUT`/`PATCH`/`DELETE` under `/admin`, `/rbac`, and `/auth` are recorded by default; `audit: false` excludes a route, `audit: true` includes one (e.g. a `GET` or `/store` route), and an `AuditRouteConfig` object (`action`, `resource(req, body)`, `requestData(req)`, `responseData(req, body)`, `metadata(req, body)`) includes it and overrides the defaults. `metadata` is merged into the record's `metadata`, and the values the framework sets (`auth_identity_id`, `api_key_created_by`, `connection_closed`) win over it. Bodies are never stored, only what those functions return; `body` is the JSON response, passed only on success.
- Route files must be named `route.ts`/`route.js`; dynamic segments use `[param]` directories. Export `AUTHENTICATE = false` or `CORS = false` from a route file to opt out of the defaults (both default to `true`).
- Subscribers export a default handler plus `config: SubscriberConfig` with `event`; a subscriber missing `config` or `config.event` is skipped with a warning, not an error.
- Scheduled jobs export `config` with `name` and `schedule`; missing either throws at load.
- `src/jobs` and `src/subscribers` are scanned recursively: every `.ts`/`.js` file at any depth is loaded, except `index` files, `_`-prefixed files, `.d.ts`, `.spec`/`.test` files, and anything under `__tests__/`. Put helpers shared by several jobs in a `_`-prefixed file or outside the directory.
- Docs: https://docs.medusajs.com/learn/fundamentals/framework.md, https://docs.medusajs.com/learn/configurations/medusa-config.md, https://docs.medusajs.com/learn/fundamentals/api-routes/middlewares.md, https://docs.medusajs.com/learn/fundamentals/api-routes/validation.md, https://docs.medusajs.com/learn/fundamentals/medusa-container.md

## Architecture

- `src/<subpath>/index.ts` maps 1:1 to the `exports` map in `package.json`; subpaths like `utils`, `types`, `workflows-sdk`, `modules-sdk` are thin `export *` wrappers.
- `src/types/container.ts` augments `ModuleImplementations` so `container.resolve(Modules.PRODUCT)` / `ContainerRegistrationKeys.QUERY` are typed. The `utils`, `http`, `config`, `workflows-sdk`, `database` index files `import "../types/container"` to pull that augmentation in.
- `src/container.ts` exports the singleton `container`; `config/loader.ts` registers `configModule` on it at import time.
- `medusa-app-loader.ts` (`MedusaAppLoader`) bootstraps modules and links via `@medusajs/modules-sdk`.
- Boot order (driven by `packages/medusa/src/loaders/index.ts`): feature flags -> `configLoader` -> `pgConnectionLoader` -> `LinkLoader` -> `MedusaAppLoader().load()` -> `WorkflowLoader` -> `SubscriberLoader` -> `JobLoader` (only when background processors run) -> `expressLoader`/API routes.
- `http/`: `routes-loader.ts` (file-based routing), `middleware-file-loader.ts`, `router.ts` (`ApiLoader`), `middlewares/` (auth, publishable key, error handler), `utils/` (query/body validation, field restriction), `audit.ts` (audit middleware and setting resolution).
- `ApiLoader.load()` registers the audit middleware first (only when `MedusaModule.isInstalled(Modules.AUDIT)`), so 401/403 and validation failures are recorded. It looks up the route's `audit` setting with a `RoutesFinder` (most specific matcher wins) and builds the record on the response's `finish`/`close`, calling `IAuditModuleService.createAuditLogs()`. Default action: the resource followed by the segments after it (`order.cancel`, `product.batch`), or by `create` / `update` / `delete` from the method when there are none (`<METHOD> <route pattern>` when no resource can be deduced); default resource, from the route pattern alone: with path parameters, the last one is the ID and the segment before it, in singular snake case, is the type (`/admin/orders/:id/fulfillments/:fulfillment_id/cancel` -> `fulfillment`); without any, the type is the first segment after the namespace and the ID is read from the response body (`{ product: { id } }`). The namespace is the longest matching prefix in `defineMiddlewares({ audit: { namespaces: ["/v1", "/v1/admin"] } })`, combined across all middlewares files, so `/v1/admin/credits` is `credit.create`. Without a match it's the first segment (`/admin`). Actor: the `actor_type` and `actor_id` of `auth_context` as they are, otherwise `anonymous`; `impersonator_id` from `auth_context.impersonator_id`, a claim on impersonation tokens.

## Development

```bash
yarn build                                  # rimraf dist && tsc --build
yarn test                                   # jest over src/
yarn test src/http/__tests__/validate-query.spec.ts
```

- Unit tests live in `src/**/__tests__/`; `__fixtures__/` holds sample routes/subscribers/jobs used by the loader tests.
- Dependency upgrades for re-exported third-party libs go through `@medusajs/deps`, not this package's `package.json`.

## Gotchas

- `defineConfig` (in `@medusajs/utils`) always injects the default core modules; user `modules` are appended and keyed by module name, so an entry with the same key (e.g. `resolve: "@medusajs/medusa/cache-redis"`) replaces the default rather than duplicating it. Defaults cannot be removed, only swapped or `disable`d.
- Module keys must match `/^[a-zA-Z_][0-9a-zA-Z_]*$/` (`validateModuleName`); `my-module` fails at boot.
- In production, a missing `http.jwtSecret` / `http.cookieSecret` throws (`ConfigManager.rejectErrors`); in development it only warns and falls back to `"supersecret"`. Setting `jwtPublicKey` without an `algorithm` in `jwtOptions`/`jwtVerifyOptions` is also rejected. A `jwtPublicKey` that `crypto.createPublicKey()` can't parse (e.g. a PEM with literal `\n`) throws in every environment, and bearer tokens are always verified against it as a public `KeyObject`, so it is never used as an HMAC secret.
- Build validators with `z` from `@medusajs/framework/zod`: the HTTP validators are typed against and run with the Zod v4 copy in `@medusajs/deps/zod`, not whatever zod version a project installs.
- `@medusajs/framework/caching` is listed in `exports` but has no `src/caching` source and no build output; do not import it.
- The HTTP layer runs on Express 5. Write wildcard matchers as `/admin/products/{*splat}`. For backwards compatibility, `ApiLoader` still converts a bare `*` (`/admin/products/*`) with `toExpressPath`. Other Express 4 string syntax (`(a|b)`, `?`, `+`) throws at boot; use a `RegExp` matcher instead.
- `build-tools/compiler.ts` uses the TypeScript API on 5.x and 6.x, but on 7.x (no emit API) runs the project's `tsc` binary with a temporary `.medusa/tsconfig.build.json`. On 7.x, `loadTSConfigFile()` returns the `tsc --showConfig` options, so enum options are strings (`"es2021"`), not numbers.
- `path-to-regexp` (v9) is ESM-only. `ApiLoader.load()` loads it with `import()` (`preloadPathToRegexp`) before building any `RoutesFinder`, because Jest run with `--experimental-vm-modules` rejects `require()` of ESM even when the package is transformed. A `RoutesFinder` created without the preload falls back to `require()`.
- `connect-redis` (v11) is ESM-only and its `exports` map has no `require` entry, so `require()` and `dynamicImport` (which calls `require()`) both fail with `ERR_PACKAGE_PATH_NOT_EXPORTED`. `expressLoader` loads it with `await import()` only when `redisUrl` is set; never import it at the top level. Under Jest, it needs the `@medusajs/test-utils` preset's `resolver`, since Jest compiles that `import()` to `require()`.
- `audit` settings for the same matcher and method in several source directories (core, then plugins, then the application) resolve to the last one, and two objects are shallow-merged, so an application can add `requestData` to a core route without restating its `action`. A more specific matcher still wins over a less specific one from a later directory, so `{ matcher: "/admin/products*", audit: false }` does not turn off a core setting on `/admin/products`.
- Nothing in the audit middleware may throw into, delay, or alter a request: errors from `audit` functions or `createAuditLogs()` are logged as warnings and ignored. A reference to the JSON response body is kept (by wrapping `res.json`) for the created resource's ID and the setting's functions; it is never stored.
- `ApiLoader` registers every route and middleware on its own `Router`, which `load()` mounts on the app once, after the route files are scanned. `clearAllResources()` (used by backend HMR) empties only that router, so middlewares other loaders add to the app (e.g. `session()` from `expressLoader`, the admin at `/app`) survive a reload. In HMR mode (`backend_hmr`), `ApiLoader` caches per-directory routes/middlewares and compiled Express layers and exposes `reloadFiles()` to hot-swap handler-only route edits in place without rebuilding the router. The error handler stays on the app, after the router, and calls the one from the latest `load()`, because Express doesn't pass errors from earlier app middlewares into a mounted router. Code that walks `app._router.stack` must descend into nested routers to find API routes.
- `authenticate` with `session` looks up the session's provider identity on every request and drops a session issued (`iat`) before its credentials were last updated (`IAuthModuleService.getCredentialsUpdatedAt`), so a password reset signs out earlier sessions. Bearer tokens aren't checked; they stay valid until they expire.
- On routes that require MFA (`requireMfa`, on by default for authenticated routes), `authenticate` doesn't trust an `mfa_enabled: false` claim: it looks up the identity's enabled factors (`IAuthModuleService.listAuthMfa`), so a token or session issued before MFA was enabled must complete a challenge. That's one extra query per request for identities without MFA.
- `validateAndTransformQuery` consumes and resets `req.allowed`, so custom allowed fields must be set by a middleware that runs before it on the same route.
- `additionalDataValidator` from `defineMiddlewares` only reaches routes whose validator is a factory: `validateAndTransformBody` and `validateAndTransformQuery` both call it with the route's validator. Query values arrive as strings (`additional_data[count]=3` is `"3"`), so validators need `z.coerce`. `additional_data` stays in `req.validatedQuery` and is never added to `req.filterableFields`.
- `expressLoader` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Content-Security-Policy: frame-ancestors 'self'` on every response (including the admin) and disables `X-Powered-By`. Configure with `http.securityHeaders`: `frameAncestors` allows cross-origin iframes (and drops `X-Frame-Options`), `enabled: false` skips the headers. `X-Powered-By` stays disabled either way. `admin.htmlHeaders` replaces any of these on the admin's HTML (applied by `@medusajs/admin-bundler`'s `serve`).
- Files under `/static` (local file provider uploads) also get `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, even with `securityHeaders.enabled: false`.
- The HTTP request log (morgan, in `expressLoader`) redacts every query value in the URL and `Referer` to `[redacted]` (`redactUrlForLog`), except `limit`, `offset`, `order`, `fields`, and `with_deleted`, so invite/reset tokens and emails never reach logs. Log any new URL field through `redactUrlForLog`.
- With a build manifest set (`setBuildManifest` from `@medusajs/utils`), the route, middleware, subscriber and workflow loaders register stand-ins from the recorded data instead of importing the files; the real file is imported on first use, through `deferredLoad`. A failed import is not cached, so the next request or event retries. `ResourceLoader.exportsFromBuildManifest(path)` is the hook subclasses override. Without a manifest the loaders import every file as before. Middleware settings that can't be serialized are recorded by presence only and read from the file on first use, by route position: a route's `additionalDataValidator` (on the first matching request) and `audit` object (`"deferred"`, while the audited request runs), and the file's `errorHandler` (on the first error, falling back to the default handler if the file fails to load). They are held as `DeferredSetting`s (`http/deferred-setting.ts`), which `router.ts` and `audit.ts` resolve; plain settings stay synchronous. `audit: true/false` and `audit.namespaces` are recorded as is. A file the build can't describe gets no entry and is imported at boot.
