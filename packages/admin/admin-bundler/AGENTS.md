# @medusajs/admin-bundler

Builds and serves the Medusa Admin for an application, and builds the admin extensions of a plugin. It wraps Vite with `@medusajs/admin-vite-plugin`, `@vitejs/plugin-react`, and `@tailwindcss/vite` (Tailwind CSS 4), and renders `@medusajs/dashboard` as the app shell.

## Using this package

Not imported by app code. The Medusa CLI calls it:

- `develop(options)`: Vite dev server in middleware mode, returned as an Express router. Used by `packages/medusa/src/loaders/admin.ts` in development.
- `serve({ outDir, htmlHeaders })`: serves a prebuilt admin with long-lived cache headers and an SPA fallback. Throws if `index.html` is missing ("run 'medusa build'"). `admin.htmlHeaders` sets any headers on the HTML only, not on the static files, replacing only the ones it names (e.g. `http.securityHeaders`' CSP; the framework's other headers stay); `develop` ignores it.
- `build(options)`: production build. Called from `packages/core/framework/src/build-tools/compiler.ts` (`medusa build`).
- `buildApp(options, { buildServer })`: production build of the admin as the client environment of a Vite app, then awaits `buildServer()` to build the backend after it (one at a time, since bundling the backend can need several GB of memory). `options` are the same as `build`'s. Called from `Compiler.buildApp` in `packages/core/framework/src/build-tools/compiler.ts` for `medusa build --bundle`, which passes the backend bundling as `buildServer` (with the admin disabled, `Compiler.buildApp` bundles the backend directly and doesn't call it).
- `plugin({ root, outDir })`: library build of a plugin's `src/admin` into `<outDir>/src/admin` (`medusa plugin:build`).

`BundlerOptions` come from the app's `admin` config in `medusa-config.ts` (`AdminOptions` in `@medusajs/types`), plus internal `outDir`, `sources`, and `plugins`:

```ts
module.exports = defineConfig({
  admin: {
    path: "/app",
    backendUrl: process.env.MEDUSA_BACKEND_URL,
    storefrontUrl: "https://storefront.example.com",
    maxUploadFileSize: 1024 * 1024 * 10,
    vite: (config) => ({
      server: { allowedHosts: [".example.com"] },
    }),
  },
})
```

Values exposed to admin code:
- Build-time defines: `__BASE__`, `__BACKEND_URL__`, `__STOREFRONT_URL__`, `__AUTH_TYPE__` (from `ADMIN_AUTH_TYPE`), `__JWT_TOKEN_STORAGE_KEY__` (from `ADMIN_JWT_TOKEN_STORAGE_KEY`), `__MAX_UPLOAD_FILE_SIZE__`.
- `import.meta.env.VITE_*`: Vite's standard prefix.
- `process.env.X`: from any env var named `PLUGIN_X`, plus `process.env.BACKEND_URL`.

Docs: https://docs.medusajs.com/learn/fundamentals/admin/environment-variables.md

## Architecture

- `src/utils/config.ts` (`getViteConfig`):
  - Vite root is `<cwd>/.medusa/client`. `writeStaticFiles` generates `index.html`, `index.css`, and an `entry.jsx` there that imports `@medusajs/dashboard` and each plugin, then renders `<App plugins={[...]} />`.
  - The generated `index.css` imports `tailwindcss`, `@medusajs/ui-preset/theme.css`, and `@medusajs/dashboard/css`, then adds an `@source` line for `.medusa/client`, the dashboard, `@medusajs/ui`, every admin source, and every plugin package. Extensions don't need their own Tailwind setup, but their classes compile with Tailwind 4 (for example `outline-hidden`, not `outline-none`).
  - `resolvePlugins` is a fallback resolver for plugin admin imports that Vite can't resolve from the project root, e.g. a default plugin installed only as a dependency of `@medusajs/medusa` in a pnpm project. It re-resolves them from the plugin's own `package.json`.
  - `admin.vite` output is merged last with Vite's `mergeConfig`.
- `src/commands/build.ts`: `build` and `buildApp` force `NODE_ENV=production` while Vite builds the admin (the CLI defaults it to `development`, which would ship dev React), then restore it. `buildApp` restores it before calling `buildServer`.
- `src/commands/plugin.ts`:
  - Externalizes all of the plugin's `dependencies`, `peerDependencies`, and `devDependencies`, plus React, React Router, `react-i18next`, `@medusajs/js-sdk`, `@medusajs/admin-sdk`, and `@tanstack/react-query`.
  - Outputs `es` and `cjs` with chunks in `_chunks/`.
  - Forces `NODE_ENV=production` during the build.
- `src/commands/develop.ts` returns 403 for `/__open-in-editor` (GHSA-v6wh-96g9-6wx3). Keep that block.

## Development

```bash
yarn build   # tsup, then scripts/assert-esm-imports.mjs
yarn test    # vitest, specs in src/**/__tests__
```

`src/commands/__tests__/plugin.spec.ts` runs a full `plugin()` build of a fixture plugin in a temp directory; the other specs cover helpers. `develop` and `build` have no tests, so exercise them through a test app with `medusa develop` and `medusa build`.

## Gotchas

- The package ships as CJS, but `vite` (v6+), `@vitejs/plugin-react` (v5+) and `get-port` (v6+) are ESM-only:
  - Always load them with `await import(...)`, never top-level imports.
  - `scripts/assert-esm-imports.mjs` fails the build if esbuild rewrites those imports into `require()`.
- `build.target` is pinned to `"baseline-widely-available"` in both `config.ts` and `plugin.ts`. Keep the two in sync: plugin bundles load inside the dashboard bundle.
- Dev HMR env vars:
  - `HMR_PORT` (default: a free port), `HMR_PROTOCOL`, `HMR_HOST`, `HMR_CLIENT_PORT`.
  - `HMR_BIND_HOST` is ignored when the merged config already sets `server.hmr.server`.
- `__MEDUSA_ADMIN_ADDITIONAL_ALLOWED_HOSTS` (comma-separated) sets Vite `server.allowedHosts`.
- `css.postcss` is an inline config with no plugins, so Vite doesn't load a `postcss.config.*` from the project or a parent directory (e.g. a leftover Tailwind 3 `tailwindcss: {}` entry would break the build). Add PostCSS plugins through `admin.vite`.
- `optimizeDeps.exclude` must list every `VIRTUAL_MODULES` id. Vite pre-bundling would otherwise try to resolve them.
- `resolve.tsconfigPaths` is on in `getViteConfig`, so Vite resolves `paths` aliases with the tsconfig closest to each file. That lets a local plugin's `src/admin` (loaded as source in development) use its own aliases, and it also applies to the host app's own admin customizations, which can now use the host's tsconfig `paths`. `plugin()` doesn't need it: the library build already resolves aliases.
