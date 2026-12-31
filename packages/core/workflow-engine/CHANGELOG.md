# @medusajs/workflow-engine

## 2.25.10

### Patch Changes

- Updated dependencies [[`c47a09a`](https://github.com/medusajs/medusa/commit/c47a09ab83e4ad3346882f008cb3e3b70e8c7651), [`efcf785`](https://github.com/medusajs/medusa/commit/efcf78599b1368c591282c6c5bc95650e3105096), [`db35263`](https://github.com/medusajs/medusa/commit/db35263d0b6f67cbdd4e56262441e09d0872256f)]:
  - @medusajs/utils@2.25.10

## 2.25.9

### Patch Changes

- Updated dependencies [[`bcca1e1`](https://github.com/medusajs/medusa/commit/bcca1e18c19dba5e62b9fe267495b35bcc343d4d), [`c048af3`](https://github.com/medusajs/medusa/commit/c048af36d321f3190ac8d33c9148290aace7aaf2)]:
  - @medusajs/utils@2.25.9

## 2.25.8

### Patch Changes

- Updated dependencies [[`8fe2781`](https://github.com/medusajs/medusa/commit/8fe2781ce5b179dc78414073f74fc656742089b7), [`b39d167`](https://github.com/medusajs/medusa/commit/b39d1671e8efde240f3830f5aaff9b4679f10322), [`08e7b25`](https://github.com/medusajs/medusa/commit/08e7b25a917bd81c260459e1bde0b45c55af8e4e), [`1a997e8`](https://github.com/medusajs/medusa/commit/1a997e8901c2ffc34b93f1b2670a65902d063a61), [`b0a5f18`](https://github.com/medusajs/medusa/commit/b0a5f188fee55eeec8a274cd635d78e1f3748044)]:
  - @medusajs/utils@2.25.8

## 2.25.7

### Patch Changes

- Updated dependencies [[`c4a6c97`](https://github.com/medusajs/medusa/commit/c4a6c9734e7a6484a380e5cec9420907e930594d), [`f17c114`](https://github.com/medusajs/medusa/commit/f17c114c39508c3ad91db493ee7fe0b865405249)]:
  - @medusajs/utils@2.25.7

## 2.25.6

### Patch Changes

- [#18609](https://github.com/medusajs/medusa/pull/18609) [`c4e9ef1`](https://github.com/medusajs/medusa/commit/c4e9ef1a13938cd8eb2f10c4382eff2fc2dbce4a) Thanks [@sradevski](https://github.com/sradevski)! - chore(types,orchestration,workflow-engine,workflows-sdk,workflows,core-flows): deprecate the `store` workflow option in favor of `durability`, and don't save executions with `store: false` because of `retentionTime`

- Updated dependencies []:
  - @medusajs/utils@2.25.6

## 2.25.5

### Patch Changes

- Updated dependencies [[`611af9c`](https://github.com/medusajs/medusa/commit/611af9c1cb4731ea025bbfd4786d91fc42b49c85)]:
  - @medusajs/utils@2.25.5

## 2.25.4

### Patch Changes

- Updated dependencies [[`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3)]:
  - @medusajs/utils@2.25.4

## 2.25.3

### Patch Changes

- [#18502](https://github.com/medusajs/medusa/pull/18502) [`d35923a`](https://github.com/medusajs/medusa/commit/d35923a6a192db0824861d9986c98db07ec473ab) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard,medusa,js-sdk,workflows,workflow-engine,types): cancel and rerun workflow executions, complete or fail waiting steps, and retry failed reverts from the admin

- Updated dependencies [[`71ecb40`](https://github.com/medusajs/medusa/commit/71ecb409c7b0964e9f72f27fd85773eb086ffcfc)]:
  - @medusajs/utils@2.25.3

## 2.25.2

### Patch Changes

- [#18375](https://github.com/medusajs/medusa/pull/18375) [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43) Thanks [@sradevski](https://github.com/sradevski)! - fix(utils,workflow-engine): claim at most the limit of due rows, picking them once in a materialized CTE

- [#18375](https://github.com/medusajs/medusa/pull/18375) [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43) Thanks [@sradevski](https://github.com/sradevski)! - chore(utils,framework,workflow-engine,workflows): move the workflow engine's generic dispatch code (SQL client, notifiers, periodic tasks, claiming and polling) into `@medusajs/utils/distributed-dispatcher`, and its dedicated Postgres pool into `ModulesSdkUtils`, shared per database and Redis URL in a process

- Updated dependencies [[`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`1ff3d55`](https://github.com/medusajs/medusa/commit/1ff3d554a848397de2a4bba898e3e7c3bdf027fc)]:
  - @medusajs/utils@2.25.2

## 2.25.1

### Patch Changes

- [#18436](https://github.com/medusajs/medusa/pull/18436) [`be5f736`](https://github.com/medusajs/medusa/commit/be5f736586bf5c83061010243b34963f8ec72cc3) Thanks [@sradevski](https://github.com/sradevski)! - fix(workflow-engine): treat an interrupted step as a failed attempt, run again only while it has retries left

  A step still running when its instance crashes, or when a graceful shutdown hands its run over after `shutdownGraceMs`, now runs again only if it has `maxRetries` left; otherwise the run fails and compensates. A step that runs a child workflow keeps waiting on that child. Give retries to long steps that are safe to repeat, or raise `shutdownGraceMs`, so rolling deploys don't fail them.

- [#18401](https://github.com/medusajs/medusa/pull/18401) [`8966ff0`](https://github.com/medusajs/medusa/commit/8966ff0b1a28dc807c84e8d8b532e21445803e4b) Thanks [@sradevski](https://github.com/sradevski)! - fix(workflow-engine): a step run again after an interruption takes over the child each of its calls started, not the same one for every call

## 2.25.0

## 2.24.3

### Patch Changes

- [#18327](https://github.com/medusajs/medusa/pull/18327) [`0956039`](https://github.com/medusajs/medusa/commit/095603983043aa86ed2e4cacf140b0003407837c) Thanks [@sradevski](https://github.com/sradevski)! - feat(workflow-engine,workflows): without recovery, cancel and compensate runs whose instance stopped mid-run once their lease expires

- [#18327](https://github.com/medusajs/medusa/pull/18327) [`0956039`](https://github.com/medusajs/medusa/commit/095603983043aa86ed2e4cacf140b0003407837c) Thanks [@sradevski](https://github.com/sradevski)! - feat(workflow-engine): with `quietWhenIdle`, poll as usual for a minute after the engine last ran workflow work

## 2.24.2

### Patch Changes

- [#18317](https://github.com/medusajs/medusa/pull/18317) [`18ec5ff`](https://github.com/medusajs/medusa/commit/18ec5ff26b63a0a2f700e85b272d30fb8bb947b1) Thanks [@sradevski](https://github.com/sradevski)! - feat(workflow-engine,workflows): add `quietWhenIdle`, `fallbackPollIntervalMs` and `handlePollIntervalMs` so an idle instance can let the database suspend

- [#17367](https://github.com/medusajs/medusa/pull/17367) [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2) Thanks [@sradevski](https://github.com/sradevski)! - feat: add a new workflow engine and the Postgres-backed workflows module that runs it, replacing the in-memory and Redis workflow engine modules

  - `@medusajs/workflow-engine`: the runtime, with Postgres and in-memory stores, timers, schedules, crash recovery, an outbox for grouped events, and a Redis notifier. The engine has its own small database pool for checkpoints and heartbeats, and one elected instance runs retention and recovery.
  - `@medusajs/workflows`: the Workflow Engine Module on that runtime. The dashboard shows executions from the engine's step graph.
  - `@medusajs/workflows-sdk`: workflows are compiled for the new engine, the module's run method is typed from the workflow, and running workflows directly is deprecated. `MedusaWorkflow` and the `@medusajs/framework/orchestration` entry point are removed.
  - `@medusajs/utils`, `@medusajs/modules-sdk`: `defineConfig` replaces the in-memory and Redis workflow engine modules with the workflows module, and loading a removed workflow engine module fails.
  - `@medusajs/test-utils`: module service methods are bound in the module test runner proxy, so services with private class members work in tests.
  - `@medusajs/eslint-plugin`: `import-from-framework-not-internal` no longer rewrites `@medusajs/orchestration` imports.
