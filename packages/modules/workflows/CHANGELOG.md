# @medusajs/workflows

## 2.25.10

### Patch Changes

- Updated dependencies [[`c47a09a`](https://github.com/medusajs/medusa/commit/c47a09ab83e4ad3346882f008cb3e3b70e8c7651), [`89f1f63`](https://github.com/medusajs/medusa/commit/89f1f6352f7e131e6bd82ae6c59a75a9227c8125)]:
  - @medusajs/framework@2.25.10
  - @medusajs/workflow-engine@2.25.10

## 2.25.9

### Patch Changes

- Updated dependencies [[`434088c`](https://github.com/medusajs/medusa/commit/434088ca0e08a1603e2f34beaf9711dca83e7eb9), [`087555d`](https://github.com/medusajs/medusa/commit/087555d2b042a8fff1edd8a28303c2251bb4a417)]:
  - @medusajs/framework@2.25.9
  - @medusajs/workflow-engine@2.25.9

## 2.25.8

### Patch Changes

- Updated dependencies [[`a5e38a8`](https://github.com/medusajs/medusa/commit/a5e38a89181971527bf720a131c1626c0a95b712)]:
  - @medusajs/framework@2.25.8
  - @medusajs/workflow-engine@2.25.8

## 2.25.7

### Patch Changes

- Updated dependencies [[`515b98f`](https://github.com/medusajs/medusa/commit/515b98f0811836d2be285149faf7f3c7e456686b), [`0ffc7a5`](https://github.com/medusajs/medusa/commit/0ffc7a592fd2d63f38f2b6b4678fb586bcb8fe9e)]:
  - @medusajs/framework@2.25.7
  - @medusajs/workflow-engine@2.25.7

## 2.25.6

### Patch Changes

- [#18609](https://github.com/medusajs/medusa/pull/18609) [`c4e9ef1`](https://github.com/medusajs/medusa/commit/c4e9ef1a13938cd8eb2f10c4382eff2fc2dbce4a) Thanks [@sradevski](https://github.com/sradevski)! - chore(types,orchestration,workflow-engine,workflows-sdk,workflows,core-flows): deprecate the `store` workflow option in favor of `durability`, and don't save executions with `store: false` because of `retentionTime`

- Updated dependencies [[`c4e9ef1`](https://github.com/medusajs/medusa/commit/c4e9ef1a13938cd8eb2f10c4382eff2fc2dbce4a)]:
  - @medusajs/workflow-engine@2.25.6
  - @medusajs/framework@2.25.6

## 2.25.5

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.25.5
  - @medusajs/workflow-engine@2.25.5

## 2.25.4

### Patch Changes

- Updated dependencies [[`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3)]:
  - @medusajs/framework@2.25.4
  - @medusajs/workflow-engine@2.25.4

## 2.25.3

### Patch Changes

- [#18502](https://github.com/medusajs/medusa/pull/18502) [`d35923a`](https://github.com/medusajs/medusa/commit/d35923a6a192db0824861d9986c98db07ec473ab) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard,medusa,js-sdk,workflows,workflow-engine,types): cancel and rerun workflow executions, complete or fail waiting steps, and retry failed reverts from the admin

- [#18478](https://github.com/medusajs/medusa/pull/18478) [`33ec534`](https://github.com/medusajs/medusa/commit/33ec5343e880713253d9b919df6e493445f9af28) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard,medusa,js-sdk,workflows,types): redesign the workflow pages for the v2 workflow engine, with step timings, errors and results

- Updated dependencies [[`d35923a`](https://github.com/medusajs/medusa/commit/d35923a6a192db0824861d9986c98db07ec473ab)]:
  - @medusajs/workflow-engine@2.25.3
  - @medusajs/framework@2.25.3

## 2.25.2

### Patch Changes

- [#18375](https://github.com/medusajs/medusa/pull/18375) [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43) Thanks [@sradevski](https://github.com/sradevski)! - chore(utils,framework,workflow-engine,workflows): move the workflow engine's generic dispatch code (SQL client, notifiers, periodic tasks, claiming and polling) into `@medusajs/utils/distributed-dispatcher`, and its dedicated Postgres pool into `ModulesSdkUtils`, shared per database and Redis URL in a process

- [#18417](https://github.com/medusajs/medusa/pull/18417) [`1ff3d55`](https://github.com/medusajs/medusa/commit/1ff3d554a848397de2a4bba898e3e7c3bdf027fc) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,utils,types,workflows,test-utils): add idle mode, Redis wake-ups, a separate-database mode and metrics to the Postgres event bus, sharing the dispatcher pool and Redis notifier with the workflow engine, and mark generated subscriber ids on their descriptors

- Updated dependencies [[`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`dfd9920`](https://github.com/medusajs/medusa/commit/dfd9920a91392a1d6df42d0920f9d56def6c579f), [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`22faccd`](https://github.com/medusajs/medusa/commit/22faccdf2feafb8b7d7a84fdc41019dc51fec174)]:
  - @medusajs/workflow-engine@2.25.2
  - @medusajs/framework@2.25.2

## 2.25.1

### Patch Changes

- [#18436](https://github.com/medusajs/medusa/pull/18436) [`be5f736`](https://github.com/medusajs/medusa/commit/be5f736586bf5c83061010243b34963f8ec72cc3) Thanks [@sradevski](https://github.com/sradevski)! - fix(workflow-engine): treat an interrupted step as a failed attempt, run again only while it has retries left

  A step still running when its instance crashes, or when a graceful shutdown hands its run over after `shutdownGraceMs`, now runs again only if it has `maxRetries` left; otherwise the run fails and compensates. A step that runs a child workflow keeps waiting on that child. Give retries to long steps that are safe to repeat, or raise `shutdownGraceMs`, so rolling deploys don't fail them.

- Updated dependencies [[`be5f736`](https://github.com/medusajs/medusa/commit/be5f736586bf5c83061010243b34963f8ec72cc3), [`b13a740`](https://github.com/medusajs/medusa/commit/b13a74056df23ba6b145ebd3feae3c1202137d63), [`8966ff0`](https://github.com/medusajs/medusa/commit/8966ff0b1a28dc807c84e8d8b532e21445803e4b)]:
  - @medusajs/workflow-engine@2.25.1
  - @medusajs/framework@2.25.1

## 2.25.0

### Patch Changes

- Updated dependencies [[`63e0721`](https://github.com/medusajs/medusa/commit/63e07212b09f07b09518ce0b35914c426714f165), [`6533f17`](https://github.com/medusajs/medusa/commit/6533f172fd8bac53bde439bf97c996fb16230b61)]:
  - @medusajs/framework@2.25.0
  - @medusajs/workflow-engine@2.25.0

## 2.24.3

### Patch Changes

- [#18327](https://github.com/medusajs/medusa/pull/18327) [`0956039`](https://github.com/medusajs/medusa/commit/095603983043aa86ed2e4cacf140b0003407837c) Thanks [@sradevski](https://github.com/sradevski)! - feat(workflow-engine,workflows): without recovery, cancel and compensate runs whose instance stopped mid-run once their lease expires

- Updated dependencies [[`0956039`](https://github.com/medusajs/medusa/commit/095603983043aa86ed2e4cacf140b0003407837c), [`0956039`](https://github.com/medusajs/medusa/commit/095603983043aa86ed2e4cacf140b0003407837c)]:
  - @medusajs/workflow-engine@2.24.3
  - @medusajs/framework@2.24.3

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

- Updated dependencies [[`18ec5ff`](https://github.com/medusajs/medusa/commit/18ec5ff26b63a0a2f700e85b272d30fb8bb947b1), [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2), [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2)]:
  - @medusajs/workflow-engine@2.24.2
  - @medusajs/framework@2.24.2
