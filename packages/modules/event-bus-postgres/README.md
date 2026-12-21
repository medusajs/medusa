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
  @medusajs/event-bus-postgres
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

Postgres Event Bus Module for Medusa: an event bus that stores events in your application's database and runs subscribers from worker instances, at least once, without Redis. Failed subscribers are retried with backoff, only the ones that failed run again, and events that exhaust their attempts are kept as dead letters, for 30 days by default. It ships with `@medusajs/medusa` and is registered as `@medusajs/medusa/event-bus-postgres`.

## At a glance

| | |
| --- | --- |
| Package | `@medusajs/event-bus-postgres` |
| Type | Infrastructure Module |
| Module key | `Modules.EVENT_BUS` (`"event_bus"`) |
| Registered by default | No |

## Installation

No installation needed. The module ships with `@medusajs/medusa` and uses the application's database.

## Usage

Register the module in `medusa-config.ts`:

```ts
import { defineConfig } from "@medusajs/framework/utils"

module.exports = defineConfig({
  // ...
  modules: [
    {
      resolve: "@medusajs/medusa/event-bus-postgres",
      options: {
        jobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
      },
    },
  ],
})
```

Then run `npx medusa db:migrate` to create the `event_bus_message` table.

Events are delivered by instances whose `workerMode` is `worker` or `shared`.

## Configuration

| Option | Type | Description | Default |
| --- | --- | --- | --- |
| `concurrency` | `number` | How many events an instance delivers at once. | `10` |
| `pollIntervalMs` | `number` | How often an idle instance checks for due events, in milliseconds. | `1000` |
| `subscriberTimeoutMs` | `number` | How long a subscriber may run before its attempt counts as failed, in milliseconds. | `60000` |
| `deadLetterRetentionDays` | `number` | How many days dead letters are kept before they are deleted. | `30` |
| `jobOptions` | `{ attempts?, backoff?, delay?, priority? }` | Defaults for every emitted event. `backoff` is a number of milliseconds, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`. Options passed to `emit` override them. | `{ attempts: 1 }` |

## Emit options

The provider reads the same emit options as `@medusajs/event-bus-redis`, with the same meaning:

| Option | Description |
| --- | --- |
| `attempts`, `backoff` | How many times subscribers are attempted, and how long to wait between attempts. Only the subscribers that failed run again. |
| `delay` | Milliseconds to wait before the event can be delivered, at most one year (a longer delay is lowered with a warning). For a grouped event, the wait starts when its group is released, and is at most about 24 days. |
| `priority` | From `1` to `EventPriority.LOWEST`. A lower number is delivered first, strictly: under steady load, higher numbers wait. Defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` for `internal` events. |
| `jobId`, `deduplication: { id }` | Drops the event while an earlier one with the same id is still pending. Once that one is delivered or dead, the id is accepted again. Longer deduplication windows (`ttl`) and debounce modes are not supported. |

Other BullMQ options, such as `removeOnComplete`, are ignored with a warning.

Grouped events (emitted with `metadata.eventGroupId`) are stored until `releaseGroupedEvents` makes them deliverable or `clearGroupedEvents` removes them. A group expires after 24 hours, or after `groupedEventsTTL` seconds if that is longer (at most one year). An expired group can't be released, and is removed within the hour.

## Dead letters

An event whose subscribers still fail after its last attempt is kept for `deadLetterRetentionDays` (30 by default). A dead letter stores the event's data and metadata and the error messages of its failed subscribers in plain text, so set the retention to what your data-retention policy allows. List and retry dead letters from the module's service:

```ts
import type { IPostgresEventBusService } from "@medusajs/medusa/event-bus-postgres"

const eventBus = container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)

const deadLetters = await eventBus.listDeadLetters({ eventName: "order.placed" })
await eventBus.retryDeadLetters(deadLetters.map((deadLetter) => deadLetter.id))
```

A retry runs only the subscribers that had not succeeded. `listDeadLetters` returns at most 500 dead letters per call.

## Database maintenance

Every event is inserted, updated when it is claimed, and deleted once delivered, so `event_bus_message` accumulates dead tuples quickly under load. Postgres's default autovacuum settings react late on such a table, and a long-running transaction elsewhere on the database (a report, `pg_dump`) holds vacuum back, which slows claims down. On a busy store, vacuum the table more often:

```sql
ALTER TABLE event_bus_message SET (
  autovacuum_vacuum_scale_factor = 0.01,
  autovacuum_vacuum_threshold = 1000
);
```

## Resources

- [Event Module](https://docs.medusajs.com/resources/infrastructure-modules/event)
- [Events and Subscribers](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers)
