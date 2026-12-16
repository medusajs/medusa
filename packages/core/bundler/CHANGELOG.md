# @medusajs/bundler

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
