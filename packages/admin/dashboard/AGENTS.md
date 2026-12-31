# @medusajs/dashboard

The Medusa Admin single-page app (React, Vite, React Router, TanStack Query, `@medusajs/ui`). Applications never run it directly: `@medusajs/admin-bundler` mounts it at `admin.path` (default `/app`) and feeds it app and plugin extensions through `virtual:medusa/*` modules.

## Using this package

Widgets and UI routes are declared with `@medusajs/admin-sdk`. This package supplies the building blocks to use inside them (public since v2.21.0):

- `@medusajs/dashboard/components`: `LayoutComposer`, `DataTable`, `DataGrid`, `ActionMenu`, `RouteDrawer`, `RouteFocusModal`, `StackedDrawer`, `StackedFocusModal`, `useRouteModal`, `Form`, `Combobox`, `SectionRow`, `JsonViewSection`, product table cells, ...
- `@medusajs/dashboard/hooks`: TanStack Query hooks per resource (`useProducts`, `useOrder`, `useRegions`, ...) and their query key factories (`productsQueryKeys`, ...), plus `useQueryParams`, `useDate`, `useComboboxData`.
- `@medusajs/dashboard/lib`: `defineCellRenderer`, `defineSearchEntity`, `formatCurrency`, `getStylizedAmount`, `countries`, `getCountryDisplayName`, `formatLocaleCode`, address and validation helpers.
- `@medusajs/dashboard` (root): types `Resources` (for i18next type augmentation) and `DashboardPlugin`.

Only what `src/exports/*` re-exports is public. Never deep-import from `src/`.

```tsx
import { useProducts, productsQueryKeys } from "@medusajs/dashboard/hooks"
import { useQueryClient } from "@tanstack/react-query"

const ProductCount = () => {
  const queryClient = useQueryClient()
  const { products, count, isPending } = useProducts({ limit: 10 })

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: productsQueryKeys.lists() })
  // ...
}
```

Expose injection zones on a custom page with `LayoutComposer` (zones are `<prefix>` and `<prefix>.side`):

```tsx
import { LayoutComposer } from "@medusajs/dashboard/components"

<LayoutComposer
  widgetsZonePrefix="brand.details"
  preferredLayoutId="core:two-column"
  data={brand}
  sections={{ main: <GeneralSection brand={brand} /> }}
/>
```

Docs:
- https://docs.medusajs.com/resources/admin-components.md
- https://docs.medusajs.com/resources/admin-components/layouts/layout-composer.md
- https://docs.medusajs.com/resources/admin-components/hooks.md
- https://docs.medusajs.com/learn/fundamentals/admin/custom-injection-zones.md

## Architecture

- `src/app.tsx`: entry. Imports the `virtual:medusa/*` modules; tsup keeps them `external` so `@medusajs/admin-vite-plugin` resolves them when the host app builds.
- `src/dashboard-app/`: `DashboardApp` merges core routes with extension routes, menu items, widgets, custom-field forms/displays, and layouts. `routes/get-route.map.tsx` is the core route table; every page is lazy-loaded.
- `src/routes/<domain>/<domain>-<page>/`: each page's `index.ts` exports `Component`, and optionally `loader`, `Breadcrumb`, `seo`, consumed by `lazy()` in the route map. Create/edit forms are child routes rendered in `RouteDrawer` / `RouteFocusModal` through the parent's `<Outlet />`.
- `src/hooks/api/<resource>.tsx`: one file per resource:
  - `xQueryKeys = queryKeysFactory("x")` (`all`, `lists()`, `list(query)`, `details()`, `detail(id, query)`).
  - Query hooks call `sdk.admin.*` from `src/lib/client` and return `{ ...data, ...rest }`.
  - Mutation hooks invalidate the affected `lists()` / `detail(id)` keys in `onSuccess`, then call `options?.onSuccess?.(...)`.
- Detail-page loaders prefetch with `queryClient.getQueryData(key) ?? queryClient.fetchQuery(...)` using the same key and `fields` as the page's hook, which then receives the result as `initialData`. Keep loader and hook `fields` identical or the cache misses.
- Detail and list pages render `LayoutComposer` with `widgetsZonePrefix` set to the page's injection zone and wrap each core section in `<LayoutComposer.Entry id="...">`.
- `src/hooks/api/modules.tsx`: `useIsModuleInstalled(key)` / `isModuleInstalled(modules, key)` read `GET /admin/modules`, which lists only modules that loaded (a licensed module doesn't load without its license). Keys: `RBAC_MODULE_KEY` (`"rbac"`), `AUDIT_MODULE_KEY` (`"audit"`).
- `src/routes/audit-logs/`: read-only audit log pages at `/settings/audit-logs` and `/settings/audit-logs/:id`, behind `audit_log:read`. The Settings item shows only when `AUDIT_MODULE_KEY` is installed and the user can read `audit_log`; `common/audit-module-loader.ts` on the parent route throws a 404 so a direct URL without the module renders the not-found screen. `user` actors are shown by name and email (`common/use-audit-log-actor-users.ts`, one batched `useUsers` call, skipped without `user:read`); the ID shows on the detail page and as the fallback.
- `src/routes/events/`: the Events pages at `/settings/events` (failed events, `/queue`, `/delivered`, `/subscribers`), `/settings/events/:id` (a failed event) and `/settings/events/delivered/:id`, behind `event:read`; retry needs `event:update`, discard `event:delete`, and revealing a payload `event_payload:read`. `useEventSummary` returns `summary: null` when the event bus doesn't store events, and only Subscribers works then. The queue is refreshed by hand: polling would keep an idle database awake.
- `src/routes/assets/`: the Files page (assets: files stored through the File Module) at `/settings/files`, behind the `file` permissions. Files are uploaded and deleted through `sdk.admin.upload` (deleting takes the asset's `file_id`), and `sdk.admin.asset` only reads and annotates them. An asset whose `provider_id` differs from the response's `active_provider_id` can't be edited or deleted. The References column shows each asset's `reference_counts`, and the detail page lists `GET /admin/assets/:id/references`; both come from the File Module's `asset_reference` table. Each row there can be unlinked with `file:update` (`DELETE /admin/assets/:id/references/:reference_id`); a core subscriber then removes the product image, so products update shortly after the response. To label another known model in the column, add its plural keys under `assets.references.models` in `en.json`. `src/routes/products/common/components/asset-picker/` selects existing public images in the product create and edit media forms, which send them as `{ url }`; the server links an image to the file with the same URL. It keeps its table state out of the URL because the edit media form blocks search param changes while it's dirty.
- `src/lib/client/client.ts`: JS SDK instance built from bundler defines `__BACKEND_URL__`, `__AUTH_TYPE__` (default `"session"`), `__JWT_TOKEN_STORAGE_KEY__`.
- `src/i18n/translations/`: `en.json` is the source of truth; `$schema.json` is generated from it.

## Development

```bash
yarn build          # tsc (TS 7) typecheck, then tsup
yarn typecheck
yarn lint
yarn test           # vitest --run
yarn test src/lib/__tests__/promotions.spec.ts
yarn dev            # standalone Vite dev server
yarn i18n:schema    # regenerate translations/$schema.json from en.json
yarn i18n:validate de.json
yarn i18n:sync missing
```

- `yarn dev` env vars (in `.env`): `VITE_MEDUSA_BACKEND_URL` (default `http://localhost:9000`), `VITE_MEDUSA_STOREFRONT_URL`, `VITE_MEDUSA_BASE`, and `VITE_MEDUSA_PROJECT`: path to a project's `src/admin` directory whose extensions should be loaded.
- Vitest runs in the `node` environment by default. Component tests need `// @vitest-environment jsdom` on the first line.
- Tests live in `__tests__/` directories or as `*.spec.tsx` beside the source.

## Gotchas

- After adding or removing keys in `en.json`, run `yarn i18n:schema` and commit `$schema.json`; `src/i18n/translations/__tests__/validate-translations.spec.ts` validates every locale against it.
- Add new strings to `en.json` only. Other locales are filled by the daily `.github/workflows/admin-i18n-sync.yml` workflow.
- The official plugins keep their own strings in `packages/plugins/{draft-order,loyalty}/src/admin/i18n/json`, but also use keys from this `en.json` (`fields.*`, `actions.*`, `products.*`, some of `draftOrders.*` and `giftCards.*`, ...). Before renaming or removing a key that looks unused here, search `packages/plugins/*/src/admin` too.
- `scripts/i18n/sync-translations.js` covers the dashboard and the plugins listed in its `PACKAGES`. When adding a plugin there, also add its directory to `TRANSLATION_DIRS` in `admin-i18n-sync.yml`. When adding a locale, add its file and `index.ts` entry to each plugin too.
- A new `widgetsZonePrefix` on a core page also needs its zones added to `INJECTION_ZONES` in `@medusajs/admin-shared`. Do not add `.before` / `.after` zones; they are legacy.
- Layout preferences are stored per `widgetsZonePrefix`, keyed by widget id and `LayoutComposer.Entry` id. Renaming an entry id drops users' saved placement for it.
- The `src/exports/*` surface is documented API for extensions. Changing a signature breaks plugins; update the matching page under `www/apps/resources/app/admin-components`.
- A new virtual module must be added to `external` in `tsup.config.cjs` and to `VIRTUAL_MODULES` in `@medusajs/admin-shared`.
- `src/app.css` ships as `@medusajs/dashboard/css` and must stay plain CSS (no `@import "tailwindcss"` or `@apply`). `@medusajs/admin-bundler` generates every utility in one Tailwind pass, so a second copy in `app.css` would override the classes of admin extensions. `src/index.css` is the Tailwind entry for `yarn dev` only.
- `DataTable` (from `@medusajs/ui`) treats a column with id `action` as the row actions menu and gives it no width. A column for a field named `action` needs another id (`columnHelper.display({ id: "..." })`).
- Use `gap-*` rather than `space-*` / `divide-*` on containers whose children can render inline popovers or conditional siblings. In Tailwind 4, `space-y-*` adds a margin to every child except the last, so a popover appended at the end shifts the layout.
- The roles permissions UI hardcodes two things from the RBAC module, both in `src/routes/roles/common/constants.ts`:
  - `PERMISSION_GROUPS` maps every core policy resource to a group (Orders, Products, ...). A resource missing from the map lands in the Custom group, next to plugin permissions. When a module adds a core resource, add it to a group and give it a label under `permissions.resources` in `en.json`; `common/__tests__/utils.spec.ts` fails until every entry of `CORE_POLICY_RESOURCES` (`@medusajs/types`) is in exactly one group.
  - `SUPER_ADMIN_ROLE_ID` mirrors `RBAC_SUPER_ADMIN_ROLE_ID` from `@medusajs/utils`, which the dashboard can't import. It hides the Delete action on that role; keep the two in sync.
- The workflow pages (`src/routes/workflow-executions/`) need the `workflow_engine_v2` feature flag for everything but `legacy/`, which holds the list table and detail sections used without it, since the legacy workflow engine modules store less about each step. The legacy modules also reject fields such as `status`, so only request `EXECUTION_LIST_FIELDS` and `EXECUTION_DETAIL_FIELDS` with the flag on.
- Pages show the executions of the v2 engine by polling: only the instance that runs a workflow streams its steps.
- Show country names with `getCountryDisplayName(iso2)` from `src/lib/data/countries.ts`, not `display_name`. It localizes the name to the admin language with `Intl.DisplayNames`, while `display_name` (static list and API) is always English.
- `yarn generate:static` writes `src/lib/currencies.ts`, but the app imports `src/lib/data/currencies.ts`. Move the output before relying on it.
