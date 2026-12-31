# @medusajs/bundler

## 2.25.10

## 2.25.9

## 2.25.8

## 2.25.7

### Patch Changes

- [#18602](https://github.com/medusajs/medusa/pull/18602) [`c4a6c97`](https://github.com/medusajs/medusa/commit/c4a6c9734e7a6484a380e5cec9420907e930594d) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): add the missing-module and bundle.include hints to error stacks only once

- [#18602](https://github.com/medusajs/medusa/pull/18602) [`c4a6c97`](https://github.com/medusajs/medusa/commit/c4a6c9734e7a6484a380e5cec9420907e930594d) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): support import.meta in TypeScript and JSX sources, and in ES modules declaring their own require

## 2.25.6

## 2.25.5

## 2.25.4

## 2.25.3

## 2.25.2

### Patch Changes

- [#18434](https://github.com/medusajs/medusa/pull/18434) [`2e4ce80`](https://github.com/medusajs/medusa/commit/2e4ce80391fae04c8f4bf9f986449b376b66cc54) Thanks [@peterlgh7](https://github.com/peterlgh7)! - perf(bundler): analyze the traced files in worker threads

## 2.25.1

### Patch Changes

- [#18311](https://github.com/medusajs/medusa/pull/18311) [`f084845`](https://github.com/medusajs/medusa/commit/f0848450dbc424722fc5abc7386fb7056902c713) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(bundler,medusa,cli): add medusa bundle:analyze to inspect a bundled build

- [#18389](https://github.com/medusajs/medusa/pull/18389) [`f33ce36`](https://github.com/medusajs/medusa/commit/f33ce364ebea0c3f29110f081e02dfc5078332e1) Thanks [@peterlgh7](https://github.com/peterlgh7)! - feat(bundler): keep pg out of the bundle, copy packages kept out at their installed path

## 2.25.0

### Patch Changes

- [#18323](https://github.com/medusajs/medusa/pull/18323) [`efe42c0`](https://github.com/medusajs/medusa/commit/efe42c0ddcf003cb1096b6c95e9ab229528d3f54) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(bundler,medusa,types): add bundle.external to keep packages out of the bundle

- [#18400](https://github.com/medusajs/medusa/pull/18400) [`e43074a`](https://github.com/medusajs/medusa/commit/e43074ab251069c479011fff8e8d617f43b86c00) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): respect the JSX runtime configured by workspace packages

## 2.24.3

### Patch Changes

- [#18324](https://github.com/medusajs/medusa/pull/18324) [`34b0389`](https://github.com/medusajs/medusa/commit/34b03895c1dca265b17e331a09851bcd55b6ae39) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): build an app that has a folder named like a file, such as the route `/widget.js`

- [#18334](https://github.com/medusajs/medusa/pull/18334) [`c8889f4`](https://github.com/medusajs/medusa/commit/c8889f4b8e348b047c399eeae33f21190109afd4) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): don't resolve the compiled app's imports through the project's tsconfig paths, which bundled files twice

- [#18312](https://github.com/medusajs/medusa/pull/18312) [`d771bce`](https://github.com/medusajs/medusa/commit/d771bcec9b66acb6501295ba8a1e7c23e46e18e6) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler,medusa,modules-sdk): give the same bundle for two builds of the same app

- [#18348](https://github.com/medusajs/medusa/pull/18348) [`376582a`](https://github.com/medusajs/medusa/commit/376582aa7e5d0d84c53b119f23e415694fbb723e) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): reject different versions targeting one vendored directory and warn for duplicate installations

- [#18349](https://github.com/medusajs/medusa/pull/18349) [`42a916f`](https://github.com/medusajs/medusa/commit/42a916f6c4e564e6b7b1c89fe4d809f8aa9de5e1) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): preserve embedded file bytes, read encodings, byte sizes and optional stat lookups

## 2.24.2

## 2.24.1

### Patch Changes

- [#18287](https://github.com/medusajs/medusa/pull/18287) [`2755bec`](https://github.com/medusajs/medusa/commit/2755bec7376912cbeb184f166dd89b718579e34a) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(medusa,bundler): bundle providers that medusa-config enables only at run time

- [#18286](https://github.com/medusajs/medusa/pull/18286) [`3057df7`](https://github.com/medusajs/medusa/commit/3057df70fd19c72c502b14c2c1b6f99df265f58a) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): keep import.meta.url, filename and dirname working in bundled ES modules

- [#18285](https://github.com/medusajs/medusa/pull/18285) [`1e6eddd`](https://github.com/medusajs/medusa/commit/1e6edddbc366f0d8b1ebee41f3a3d77654206e8f) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): bundle tailwindcss, postcss and related packages when an app uses them at run time

- [#18182](https://github.com/medusajs/medusa/pull/18182) [`db83382`](https://github.com/medusajs/medusa/commit/db833825da8b61816e3198553a49074ebc31d5e1) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): avoid dumping minified bundle lines on command crashes

## 2.24.0

### Patch Changes

- [#18141](https://github.com/medusajs/medusa/pull/18141) [`e2e021f`](https://github.com/medusajs/medusa/commit/e2e021fa43b28df08ae8329fd06b25e6a4553f6b) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): bundle a route in a folder named `*`

- [#18153](https://github.com/medusajs/medusa/pull/18153) [`a42495c`](https://github.com/medusajs/medusa/commit/a42495cbfac9a9032a96c067afc18aad322c70c8) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler,medusa): harden static resource reader and embedded file checks

## 2.23.2

### Patch Changes

- [#17987](https://github.com/medusajs/medusa/pull/17987) [`acd86ea`](https://github.com/medusajs/medusa/commit/acd86eaec7670d6ab72dfca94a2850e14e68fc07) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(medusa,cli,framework,admin-bundler,utils,modules-sdk,bundler): bundled backend builds with medusa build --bundle

- [#18115](https://github.com/medusajs/medusa/pull/18115) [`070868c`](https://github.com/medusajs/medusa/commit/070868c1b23efa70dbca731e256a77d052017999) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(bundler): write V8's code cache for the bundle at build time and load the bundle with it, so a bundled app doesn't hold on to the memory of parsing the whole file at boot

- [#18123](https://github.com/medusajs/medusa/pull/18123) [`9383640`](https://github.com/medusajs/medusa/commit/9383640d39a2e2e6be121913d2b33ba31a5265c1) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(medusa,bundler): load the application in a bundled build's collection pass with the loaders the CLI registers (ts-node, tsconfig-paths), so applications that depend on them at run time can be bundled

- [#18119](https://github.com/medusajs/medusa/pull/18119) [`d33ce49`](https://github.com/medusajs/medusa/commit/d33ce49461c1a90c2d5a8eb18fa330d1a43cd579) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): load a bundled file that is required again while it loads instead of looking for it on disk, and warn when a Medusa package is installed more than once

- [#18060](https://github.com/medusajs/medusa/pull/18060) [`91ee68c`](https://github.com/medusajs/medusa/commit/91ee68c3aaf78ed7fddd8eaa7828a944b2096317) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(medusa,utils,framework,types,bundler): add a `bundle.include` option that ships extra files with a bundled build, and a hint on reads of files the bundle lacks

- [#18059](https://github.com/medusajs/medusa/pull/18059) [`6791517`](https://github.com/medusajs/medusa/commit/6791517b41d3c8e1d39c6abd7763482a03f3a48d) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(medusa,utils,bundler): load check for bundled builds (node medusa-bundle.js check), run by medusa build --bundle with --check-bundle

- [#18122](https://github.com/medusajs/medusa/pull/18122) [`ce261a9`](https://github.com/medusajs/medusa/commit/ce261a92153ffae8b2ecb12e62b519b1dc3761c7) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(medusa,bundler): read routes, subscribers, workflows and hooks from their compiled source instead of loading them when collecting the bundle's build manifest

- [#18103](https://github.com/medusajs/medusa/pull/18103) [`7211e57`](https://github.com/medusajs/medusa/commit/7211e57c1d32513a4455aafdf57131f5b871c44c) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix(bundler): bundle a third-party plugin's jobs and migration scripts, and @swc/helpers

- [#18095](https://github.com/medusajs/medusa/pull/18095) [`a5c7165`](https://github.com/medusajs/medusa/commit/a5c7165c11e060a06034c92d40c556c4e92eecc8) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore(medusa,bundler): install the bundler with @medusajs/medusa

- [#18131](https://github.com/medusajs/medusa/pull/18131) [`f514d0b`](https://github.com/medusajs/medusa/commit/f514d0b3f6226190119f6a487542649681a2cb9a) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore(bundler): make bundled builds faster by resolving most imports without a round trip through esbuild and tracing files while esbuild bundles
