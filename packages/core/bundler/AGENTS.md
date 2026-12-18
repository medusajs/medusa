# @medusajs/bundler

Bundles the compiled backend of a Medusa app (`.medusa/server`) into one file, `medusa-bundle.main.js`, with a launcher, `medusa-bundle.js`, so boot evaluates as little as possible. It is specific to Medusa's compiled output (it knows `@medusajs/medusa`'s `dist` layout and the framework's runtime lookups) and is used through `medusa build --bundle`, not directly.

## Using this package

`@medusajs/medusa`'s `build` command is the only caller (`packages/medusa/src/commands/build.ts`). It is a regular dependency of `@medusajs/medusa`, in the same version, so projects don't install it themselves:

```ts
const { bundleBackend } = await import("@medusajs/bundler")
const { collectBuildManifest } = await import("./utils/bundle/collect.js")

await bundleBackend({
  directory, // the project
  outDir, // the compiled backend
  logger,
  medusaDist: path.join(__dirname, ".."), // @medusajs/medusa's dist folder
  collect: () => collectBuildManifest(outDir),
})
```

- Public API (`src/index.ts`): `bundleBackend`, `BUNDLE_FILE_NAME` (`medusa-bundle.js`), `BUNDLE_MARKER`, the analysis readers `readBundleAnalysis`, `summarizeBundle`, `explainBundle`, `formatSummary`, `formatExplanation`, and the types `BundleBackendOptions` and `Collected`. Everything else is internal.
- The launcher also has `check`, run only through `node medusa-bundle.js check` (never by the CLI): the bundle's load check, implemented in `@medusajs/medusa`'s `commands/check-bundle.ts`. `bundleBackend` writes `medusa-bundle.packages.json` (the `package.json` of every package copied into the output's `node_modules`, as `nm:` keys) for it to verify.
- `medusa start` and `medusa db:migrate*` only hand over to `medusa-bundle.js` when its first line is `BUNDLE_MARKER` (`packages/cli/medusa-cli/cli.js`, and `src/create-cli.ts` for `start` when `cli.js` fell back to the full CLI).
- The collection pass (booting the compiled app without a database to find the manifest, loaded files and file reads) is not here: `@medusajs/medusa` runs it (`commands/utils/bundle/collect.ts`, `collect-runner.ts`) and passes the result as `collect`. `Collected` is the shape it returns. It reads the resource files (routes, subscribers, workflows, hooks) from their compiled source instead of loading them; middlewares and files it can't describe load at boot. `Collected.unreadable` lists those files with why (the bundler logs a count at `info` and the list at `debug`: `describeUnreadable` and `listUnreadable` in `manifest.ts`). `Collected.loaded` includes every file the manifest references, which is how the bundler finds the `@medusajs/*` package folders to scan into the registry.
- No runtime dependency on any `@medusajs/*` package. `@medusajs/framework` is a dev dependency for `import type` only; anything resolved from Medusa (dotenv, `@medusajs/utils`, `@medusajs/cli`) is resolved from `medusaDist`.

## Architecture

`src/` by job:

- `bundle-backend.ts`: `bundleBackend`, the orchestration. Collects, selects the files, snapshots what boot reads from disk, writes the entry, runs esbuild, traces what is still loaded from disk, writes the launcher and the code cache.
- `selection.ts`: what goes into the bundle (`createRegistrable`, `scanDirectory`, `findUnusedModuleEntries`, `packagesResolvedByName`, `addPackageExportResolutions`), `BUILD_TOOLING` (never bundled or traced) and the stubs for build-only commands (`createBuildOnlyCommandMatcher`), and `createLeftOut` (what is neither bundled nor traced).
- `transforms.ts`: `createTransforms`, the esbuild plugins: external handling, lazy re-export files, lazy top-level requires (`usedOnlyThroughMembers`), and keeping each file's identity (`__filename`, `defineFileConfig`).
- `trace.ts`: the file trace and what follows from it. `traceFiles` runs `@vercel/nft` over the bundled files, `startTrace` runs it in a child process (`trace-process.ts`) while esbuild bundles, `copyTracedFiles` copies what the bundle doesn't contain next to it in the same `node_modules` layout, and `vendorPackages` copies packages with native addons and the ones `bundle.external` names.
- `include.ts`: `copyIncludedFiles`, the `bundle.include` files (from `Collected.include`): an app file lands next to the bundle at its project-relative path, a package file under the output's `node_modules` at its real path (the `nm:` layout, so pnpm's `.pnpm` folders and linked packages work); anything already there is kept, a pattern matching nothing warns, `..` and absolute patterns throw.
- `external.ts`: `resolveExternalPackages`, the `bundle.external` names (from `Collected.external`, empty when an older `@medusajs/medusa` doesn't return it): a name must be a package name (anything else throws), is resolved from the project, and warns and is skipped when not installed. A named package is never compiled in: the `externals` plugin matches by the package root of the resolved file (every installed copy, before the `BUILD_TOOLING` checks, so naming `vite` or `tailwindcss` overrides them) and leaves the import external as a native-addon package is. `bundleBackend` adds the roots resolved from the project to `vendorPackages`'s input, so a package nothing imports (loaded through a computed require) is still copied with its `dependencies` and `optionalDependencies`. `createRegistrable` leaves the package's files out of the registry, and `resolutions` into it are dropped, so lookups fall through to the copy on disk.
- `code-cache.ts`: `writeCodeCache`, V8's code cache for the main file (`medusa-bundle.main.cache`), made in a child process without running the file. The launcher compiles the main file with it (`vm.compileFunction`) and runs it as a CommonJS module, like `require` would.
- `analysis.ts`: `writeBundleAnalysis`, the `medusa-bundle.analysis.json` written at the end of the build when the `analyze` option is set (`medusa build --bundle --analyze`; version 1, sorted by key so equal builds give equal files): the esbuild metafile's module graph by key (`bytes`, `imports`, `externals`, `root` for files in the registry), what bundled code still requires at run time with a status (`copied`, `vendored`, `tooling`, `optional` for a dependency the requiring package declares as optional, `not-installed`, `not-copied`; Node's own modules are skipped) and the module entries left out. A failure to write it warns. `analyze.ts` reads it (`readBundleAnalysis`) and answers `medusa bundle:analyze` (`summarizeBundle`, `explainBundle` with import chains, and the text formatters); it does no other I/O.
- `duplicates.ts`: `findDuplicatePackages` and `describeDuplicatePackages`, the build warning for `@medusajs/*` packages installed in more than one place among the bundled files.
- `packages.ts`: package lookups (`findPackageRoot`, `readPackageName`, `packageNameOf`, `packageDistOf`, `nearestPackageDir`, `findNodeModulesRoot`, `resolveFrom`) and `isEmbeddable`, the filter for which build-time file reads are embedded in the bundle.
- `paths.ts`: the `app:` and `nm:` keys that make paths relocatable, and their run-time counterpart.
- `manifest.ts`: rewrites the manifest's paths to keys, and `describeManifest`, the build log line (counts the project's own routes and workflows, not `@medusajs/*` ones).
- `tsconfig.ts`: `ignoreProjectTsconfig`, which keeps the project's tsconfig from applying to its compiled output while esbuild runs.
- `constants.ts`, `types.ts`, `index.ts`.
- `runtime/`: code generated into the bundle, one template string per file (`entry.ts` builds the entry from the others, `launcher.ts`, `virtual-fs.ts`, `missing-module-hint.ts`, `call-entry.ts`).

Everything the code derives from `@medusajs/medusa`'s `dist` comes from `medusaDist`: `commands/start.js`, `commands/db/*.js`, the build-only commands (`build`, `develop`, `lint`, `bundle-analyze`, `plugin/`, and `@medusajs/cli`'s `dist/commands`), `modules/*.js` entries, and the `commands/utils/bundle/` folder (the collection pass), which is kept out of the bundle and the trace.

## Development

```bash
cd packages/core/bundler
yarn build
yarn test
```

`launcher.spec.ts` reads `packages/cli/medusa-cli/bundle-flags.js` (the table `cli.js` and `medusa start` use) to check the launcher's flag table matches it.

## Gotchas

- Embedded files are UTF-8 strings or `{ base64: string }` for non-UTF-8 data. `readFile*` returns fresh buffers or decodes the requested encoding. Only embedded files have byte sizes in virtual stats.

- Files the build writes next to the bundle (`medusa-bundle.js`, `.main.js`, `.packages.json`, `.analysis.json`) are skipped by `scanDirectory` (`BUNDLE_FILES`), or a rebuild into the same folder would compile the previous build's JSON in as modules. Add new ones there.
- `external` means copied by `bundle.external`, including packages with no static importer; `vendored` means copied automatically for a native addon. Both use `nm:` keys for rewritten requests. Other requests resolve from the importer after copying, so a deployed copy can have an `app:node_modules/...` key.
- Analysis reuses the build's duplicate Medusa package warnings, converting each installation root through `toKey`. Both the summary and package explanations report versions, installation paths and differing peers.
- The virtual fs answers `readFile*` only for files whose content is embedded. A file a snapshotted listing names but the bundle doesn't embed is read from the disk, which is how a `bundle.include` file inside a plugin or module package is found.
- `runtime/virtual-fs.ts` also decorates `ENOENT` errors of `readFile*` and `open*` (and so `createReadStream`) for paths in the bundle's territory with a `bundle.include` hint: message only, on a failed read only (an open for writing, appending or `r+` is left alone). Not covered: `fs.promises` `FileHandle.readFile`, `opendir`, `copyFile`, and reads made by native code.
- To check that a change to `selection.ts`, `transforms.ts` or `runtime/` leaves the bundle alone, build the same app before and after and compare `medusa-bundle.main.js`. Everything embedded in it is written in key order (the registry, the resolutions, the snapshotted directories and files, the modules that set up globals), and the collection pass merges the query graph schema from the modules' schemas in a fixed order, so two builds of the same input give the same main file: the collection pass loads modules concurrently and finds things in a different order each time. Keep new tables sorted. The code cache (`medusa-bundle.main.cache`) is not the same from one build to the next.
- The `runtime/` strings are JavaScript in template literals: escaping (`\\n`) and `${...}` matter. The launcher's flag table must stay in sync with `bundle-flags.js` in `@medusajs/cli`.
- `transforms.ts` rewrites `getCallerFilePath` in `@medusajs/utils`; if the compiled output changes, the build fails on purpose rather than shipping wrong paths.
- `findPackageRoot` is cached per directory and includes the filesystem root; `nearestPackageDir` is not cached and never checks the root. `isBuildToolingPath` (trace) matches the `node_modules` path, `BUILD_TOOLING` against a package name elsewhere.
- A plugin's `.medusa/server/src` folder is bundled whole (`pluginDirs`), like the app and first-party packages: its loaders scan folders at run time (jobs, migration scripts) that the collection pass doesn't import.
- Add new build-only tooling (anything only `medusa build` or `medusa develop` loads) to `BUILD_TOOLING`, or it is bundled and traced into every app. Only list packages nothing needs at run time: `@swc/helpers` is required by code swc compiled, so the `@swc` scope is not excluded as a whole. `tailwindcss`, `postcss`, `autoprefixer`, `lightningcss` and `jiti` are not listed for the same reason (an app can style emails with Tailwind or sanitize HTML at run time): Medusa only reaches them through `vite` and `@tailwindcss/vite`, which are.
- Files the collection pass saw read outside the app are embedded in the bundle (served by the virtual fs) only when they are inside a `node_modules` directory or a bundled package's root (`isEmbeddable`). A file a configuration reads while loading (a certificate or secret) is never embedded.
- The code cache exists for memory: parsing the whole main file at boot takes several times its size (about 180 MB for a 24 MB bundle), which the process then holds on to. V8 silently ignores a cache made by another Node version, on another architecture or with other V8 flags (`--expose-gc`, `--stack-trace-limit`, `--no-opt`, `--jitless`; heap size flags and `--inspect` are fine) and parses the file as before, so a missing or rejected cache only costs memory. The cache must be compiled with the same parameter list the launcher uses (`MAIN_PARAMETERS`). A build that can't write it warns and goes on.
- A package manager installs a package twice, at the same version, when its peer dependencies resolve differently for two dependents (e.g. the app depends on express 4 while `@medusajs/utils` needs express 5). Both copies are bundled and each has its own module state, as when the app runs unbundled. The build warns (`duplicates.ts`) but doesn't fail, and doesn't merge the copies: the bundle has to behave like the unbundled app.
- The registry's entries are `() => require(file)`: the module itself for a bundled file, a plain require that comes back to the `_load` hook for a file left external. `__medusaCallEntry` (`runtime/call-entry.ts`) tells them apart by calling: a bundled file required again while it loads (e.g. `createWorkflow` looking up the workflow whose file is loading, through a second copy of `@medusajs/utils`) gets what it exported so far, like a circular require in Node; only an external entry loads from the disk.
- Don't call `build.resolve` for every import in the `externals` plugin. Each call makes esbuild resolve with empty directory caches (a few milliseconds of CPU), and a build has tens of thousands of imports: that was most of the bundle step's time. The plugin decides from the path alone for Node's modules and for imports by path of a file or folder index that exists, and returns nothing so esbuild resolves them itself. Package names are resolved once per `resolutionScope` (the closest folder with a `node_modules`, `package.json`, `tsconfig.json` or `jsconfig.json`).
- Imports by path inside a `"type": "module"` package still go through `build.resolve`. Resolved by esbuild itself, the importing file is known to be an ES module for Node and its imports of CommonJS modules compile differently (`__toESM(x, 1)`); a path returned from the plugin loses that. Changing it changes the bundle's code.
- The trace starts before esbuild and its result is awaited before `vendorPackages` writes to the output's `node_modules`. It used to run after: a file of the app that requires a vendored package then resolved to the copy in the output, which isn't traced. `isTraceOutdated` detects that (the trace lists what the app's own files load in `fromApp`) and the trace runs again after vendoring, so the output is the same either way.
- The trace runs in a child process, not a worker thread (about a third slower there). Its input (`TraceInput`) has to be plain data. Splitting the entries over several processes doesn't help: each part walks most of the same dependency graph.
- `vendorPackages` fails on different known versions targeting one output directory. The output may be partially copied at that point. Distinct roots with matching or missing versions warn and keep the first copy; symlinks to the same root are silent. This check is separate from the duplicate bundled-package warning.
- esbuild applies the closest `tsconfig.json` above each file, which for the compiled output is the project's. Its `paths` would resolve an alias (`#lib/*`) to the TypeScript source, so a file is bundled twice, compiled and from source, each copy with its own state (a workflow hook registered twice). `ignoreProjectTsconfig` writes an empty `tsconfig.json` into the output folder for the time of the esbuild run and removes it after; one already there is left alone. Files outside the output folder (a workspace package compiled from TypeScript) keep their own tsconfig.
- `esbuild` is loaded lazily inside `bundleBackend` so importing this package costs nothing when no bundle is built.
- The bundle is CommonJS, where esbuild turns `import.meta` into an empty object, so `import.meta.url` would be `undefined`. `keepImportMeta` (`transforms.ts`) rewrites `import.meta.url`, `.filename` and `.dirname` in every file the `sources` plugin loads to expressions built from `globalThis.__medusaKeyToPath(<key>)`. It doesn't use `__filename`/`__dirname`: `keepIdentity` adds no header to files that declare them, and `const __filename = fileURLToPath(import.meta.url)` would read itself in its TDZ. Any other `import.meta` use (e.g. `import.meta.resolve`) stays empty and the build warns with the file name (`warnEmptyImportMeta`).
