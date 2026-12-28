# @medusajs/draft-order

An official Medusa plugin that adds the Draft Orders UI to the Medusa Admin (Orders > Drafts). It is admin-only: there are no API routes, workflows, or modules in `src/`. The backend lives in core: `packages/medusa/src/api/admin/draft-orders`, `packages/core/core-flows/src/draft-order`, and `sdk.admin.draftOrder` in `packages/core/js-sdk/src/admin/draft-order.ts`.

## Using this package

- Nothing to install or configure. `@medusajs/medusa` depends on it, and `defineConfig` (`packages/core/utils/src/common/define-config.ts`) always adds `{ resolve: "@medusajs/draft-order", options: {} }` to `plugins`.
- To change its entry, list it yourself in `medusa-config.ts`; user entries replace the default by `resolve` key:

```ts
module.exports = defineConfig({
  plugins: [{ resolve: "@medusajs/draft-order", options: {} }],
})
```

- The plugin takes no options.
- Custom draft-order logic belongs in core workflows/routes (or your app's own routes), not here.
- Docs: https://docs.medusajs.com/resources/commerce-modules/order/draft-orders.md

## Architecture

- `src/admin/routes/draft-orders/`: list page (`page.tsx`, `defineRouteConfig({ label: "draftOrders.domain", translationNs: "translation", nested: "/orders" })`), `@create` modal, and `[id]` detail with parallel `@<section>` routes (items, shipping, addresses, promotions, email, metadata, sales-channel, transfer-ownership, custom-items).
- RBAC: the core `/admin/draft-orders` routes are guarded by the `order` resource. Every page declares its permissions (`config.permissions` on the list, `export const handle = { permissions }` on the others) and actions are gated with `usePermissions` from `@medusajs/dashboard/hooks`. Shared permission sets live in `src/admin/lib/permissions.ts`, so an action and the route it opens check the same list. Child routes repeat `order:read`, since the deepest route's permissions replace the parent's.
- `src/admin/hooks/api/`: React Query hooks wrapping `sdk.admin.*` calls; `draft-orders.tsx` covers the edit flow (`beginEdit`, `requestEdit`, `cancelEdit`, `convertToOrder`, action-item updates).
- `src/admin/lib/queries/sdk.ts`: JS SDK client configured from the admin build globals `__BACKEND_URL__`, `__AUTH_TYPE__`, `__JWT_TOKEN_STORAGE_KEY__` (declared in `src/admin/vite-env.d.ts`).
- `src/admin/components/`: local copies of dashboard UI primitives (modals, forms, data table). Layout comes from `@medusajs/dashboard/components`.
- `src/types/http/`: local HTTP types for draft orders and orders used by the admin code.
- `src/index.ts` and `index.d.ts` are intentional no-ops for the TypeScript compiler.

## Development

```bash
yarn build:plugin          # medusa plugin:build -> .medusa/server (the only published dir)
yarn dev                   # medusa plugin:develop (watch + publish to local registry)
```

- Pure admin helpers (e.g. `src/admin/lib/utils/metadata-utils.ts`) and admin components (`.spec.tsx`, rendered with `react-dom/server`) have Jest unit tests in `__tests__/` beside them; run them with `npx jest` from the package directory (there's no `test` script). Draft-order behaviour is covered by HTTP integration tests in `integration-tests/http/__tests__/draft-order/admin/`, which exercise the core routes.
- Root `yarn build` runs `build:plugin` through turbo, after `@medusajs/medusa#build`.
- Plugin docs: https://docs.medusajs.com/learn/fundamentals/plugins.md

## Gotchas

- Don't add `@medusajs/medusa` as a dependency: it already depends on this package. `@medusajs/cli` detects plugin projects through the `@medusajs/cli` devDependency instead.
- `tsconfig.json` excludes `src/admin`; admin code is type-checked with `src/admin/tsconfig.json` (bundler resolution, `noEmit`, strict) and bundled by `plugin:build`.
- There is no Tailwind config: the app's admin build compiles the plugin's classes with Tailwind 4, so use v4 class names.
- The `exports` map lists `./workflows`, `./modules/*` and `./providers/*` from the plugin template, but none exist in `src/`. Only `./admin` resolves to real code.
- Admin translations live in `src/admin/i18n/json/<locale>.json`, loaded by `src/admin/i18n/index.ts` and merged into the dashboard's `translation` namespace. Use them with `useTranslation()` from `react-i18next` instead of hardcoded English. Add new strings to `en.json` only (under `draftOrders`): the daily `.github/workflows/admin-i18n-sync.yml` workflow fills the other locales, and missing ones fall back to English. Reuse the dashboard's shared keys (`fields.*`, `actions.*`, ...) where they fit, and don't redefine a dashboard key. `packages/admin/dashboard/scripts/i18n/__tests__/plugin-translations.spec.ts` checks these files. Format dates with `useDate()` from `@medusajs/dashboard/hooks` so they follow the admin language.
- A UI change that needs new backend behaviour usually means changing the core route, workflow, JS SDK method and `HttpTypes` together, and adding changesets for those packages too.
