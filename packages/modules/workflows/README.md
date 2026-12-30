<p align="center">
  <a href="https://www.medusajs.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://user-images.githubusercontent.com/59018053/229103275-b5e482bb-4601-46e6-8142-244f531cebdb.svg">
    <source media="(prefers-color-scheme: light)" srcset="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    <img alt="Medusa logo" src="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    </picture>
  </a>
</p>
<h1 align="center">
  @medusajs/workflows
</h1>

<h4 align="center">
  <a href="https://docs.medusajs.com">Documentation</a> |
  <a href="https://www.medusajs.com">Website</a>
</h4>

<p align="center">
  Building blocks for digital commerce
</p>
<p align="center">
  <a href="https://github.com/medusajs/medusa/blob/develop/LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Medusa is released under the MIT license." />
  </a>
  <a href="https://github.com/medusajs/medusa/blob/develop/CONTRIBUTING.md">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat" alt="PRs welcome!" />
  </a>
  <a href="https://discord.gg/xpCwq3Kfn8">
    <img src="https://img.shields.io/badge/chat-on%20discord-7289DA.svg" alt="Discord Chat" />
  </a>
  <a href="https://twitter.com/intent/follow?screen_name=medusajs">
    <img src="https://img.shields.io/twitter/follow/medusajs.svg?label=Follow%20@medusajs" alt="Follow @medusajs" />
  </a>
</p>

Workflow Engine Module for Medusa: runs your workflows, retries and compensates failed steps, runs scheduled workflows, and keeps a record of their executions. It runs on [`@medusajs/workflow-engine`](../../core/workflow-engine) and stores executions, timers and schedules in your application's PostgreSQL database, so a single instance and a deployment with many server and worker instances use the same module. It ships with `@medusajs/medusa` and is registered by default.

## At a glance

| | |
| --- | --- |
| Package | `@medusajs/workflows` |
| Type | Infrastructure Module |
| Module key | `Modules.WORKFLOW_ENGINE` (`"workflows"`) |
| Registered by default | Yes |

## Installation

No installation needed. The module ships with `@medusajs/medusa`.

## Usage

```ts
import { defineConfig } from "@medusajs/framework/utils"

module.exports = defineConfig({
  // ...
  modules: [
    {
      resolve: "@medusajs/medusa/workflows",
      options: {
        notifier: {
          type: "redis",
          url: process.env.REDIS_URL,
        },
      },
    },
  ],
})
```

## Configuration

| Option | Type | Description | Default |
| --- | --- | --- | --- |
| `store` | `"postgres" \| "memory"` | Where executions are stored. `"memory"` needs no database and suits a single instance, such as in development: executions are lost on restart and are not recovered after a crash. | `"postgres"` with a database connection, otherwise `"memory"` |
| `notifier` | `{ type: "redis", url: string }` | Lets a busy instance ask one worker to look for due work, and tells other instances when a run finishes or a step is waiting. | None |
| `pollIntervalMs` | `number` | How often an idle instance checks for due work. | `1000`, or `30000` with a notifier |
| `fallbackPollIntervalMs` | `number` | How often an idle instance checks for due work while the notifier is set but Redis is unreachable. Set it when a long `pollIntervalMs` relies on the notifier. | None: the poll interval stays the same |
| `handlePollIntervalMs` | `number` | How often a caller waiting for an execution that runs on another instance checks the database, in case the notifier's message is lost. | `pollIntervalMs` |
| `quietWhenIdle` | `boolean` | Lets the database go idle when there is no workflow work, for databases that suspend when unused. See below. | `false` |
| `recovery` | `false \| { heartbeatIntervalMs?, leaseTtlMs?, reaperIntervalMs? }` | Resumes executions of instances that stopped, for example after a crash. With `false`, such executions are cancelled and compensated about a day later instead. | `{ heartbeatIntervalMs: 5000, leaseTtlMs: 30000, reaperIntervalMs: 10000 }` |
| `maxConcurrentRuns` | `number` | Executions one instance takes on at once from timers and schedules. | `50` |
| `shutdownGraceMs` | `number` | How long shutdown waits for running steps before handing executions over. | `10000` |
| `preparedStatements` | `boolean` | Sends the engine's statements as named prepared statements, which Postgres plans once per connection. Use it with a direct connection or a pooler that supports protocol-level prepared statements, such as PgBouncer 1.22+ with `max_prepared_statements` set. `defineConfig` turns it on for Medusa Cloud. | `false` |

A workflow with `durability: "full"`, or with `store`, `retentionTime` or `idempotent` and compensation handlers, is saved after every step, so a crashed execution resumes or compensates where it stopped. A step that was running when its instance stopped counts as a failed attempt: it runs again only if it has retries left (`maxRetries`), so give retries only to steps that are safe to run twice. A step still running when a graceful shutdown hands its execution over (after `shutdownGraceMs`) is treated the same way. A workflow that would rather fail when interrupted than pay for a write per step can set `durability: "summary"` in its options: it is then saved only when it starts and when it finishes. That has no effect when a step waits, retries after a delay, times out or runs a nested workflow, since those always need every step saved. With `durability: "none"`, `retentionTime` is ignored and the execution is not saved, unless it is idempotent, scheduled or needs every step saved. The `store` option is deprecated: `false` sets `durability: "none"`, and `true` acts as `"full"` when a step can be compensated and as `"summary"` otherwise.

An execution's `updated_at` changes when its status, result, errors or other execution fields change, not when only a step is recorded.

With `quietWhenIdle`, an idle instance asks the database when the next timer or schedule is due and sleeps until then (for a minute after it last ran workflow work, it polls as usual instead), runs its cleanup only while the database is in use (at least every 12 hours), and republishes grouped events only after a failure to publish them. Combined with `recovery: false` and a long `pollIntervalMs`, an instance with nothing to do sends no queries apart from that poll, so a database that suspends when unused, such as Neon's, can do so. Without recovery, an execution that was running on an instance that crashed is not resumed: about a day later, once its lease expires, the next cleanup cancels it and runs its compensation. Executions handed over by a graceful shutdown are resumed.

```ts
options: {
  quietWhenIdle: true,
  recovery: false,
  pollIntervalMs: 6 * 60 * 60 * 1000,
  fallbackPollIntervalMs: 30_000,
  handlePollIntervalMs: 1000,
}
```

With `store: "postgres"`, checkpoints use a separate pool of 2 to 10 connections (one per 10 `maxConcurrentRuns`) and heartbeats one more connection, opened when the engine needs them and closed on shutdown. Queries made inside a step use the application's pool.

## Resources

- [Workflow Engine Module](https://docs.medusajs.com/resources/infrastructure-modules/workflow-engine)
- [Long-running workflows](https://docs.medusajs.com/learn/fundamentals/workflows/long-running-workflow)
