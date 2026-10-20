---
"@medusajs/workflow-engine": minor
"@medusajs/workflows": minor
"@medusajs/workflows-sdk": minor
"@medusajs/framework": minor
"@medusajs/types": minor
"@medusajs/utils": minor
"@medusajs/modules-sdk": minor
"@medusajs/medusa": minor
"@medusajs/dashboard": patch
"@medusajs/test-utils": patch
"@medusajs/eslint-plugin": patch
---

feat: add a new workflow engine and the Postgres-backed workflows module that runs it, replacing the in-memory and Redis workflow engine modules

- `@medusajs/workflow-engine`: the runtime, with Postgres and in-memory stores, timers, schedules, crash recovery, an outbox for grouped events, and a Redis notifier. The engine has its own small database pool for checkpoints and heartbeats, and one elected instance runs retention and recovery.
- `@medusajs/workflows`: the Workflow Engine Module on that runtime. The dashboard shows executions from the engine's step graph.
- `@medusajs/workflows-sdk`: workflows are compiled for the new engine, the module's run method is typed from the workflow, and running workflows directly is deprecated. `MedusaWorkflow` and the `@medusajs/framework/orchestration` entry point are removed.
- `@medusajs/utils`, `@medusajs/modules-sdk`: `defineConfig` replaces the in-memory and Redis workflow engine modules with the workflows module, and loading a removed workflow engine module fails.
- `@medusajs/test-utils`: module service methods are bound in the module test runner proxy, so services with private class members work in tests.
- `@medusajs/eslint-plugin`: `import-from-framework-not-internal` no longer rewrites `@medusajs/orchestration` imports.
