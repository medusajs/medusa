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

Postgres Event Bus Module for Medusa: an event bus that stores events in your application's database and runs subscribers from worker instances, at least once, without Redis. Failed subscribers are retried with backoff, only the ones that failed run again, and events that exhaust their attempts are kept as dead letters for 30 days. It ships with `@medusajs/medusa` and is registered as `@medusajs/medusa/event-bus-postgres`.

## At a glance

|                       |                                     |
| --------------------- | ----------------------------------- |
| Package               | `@medusajs/event-bus-postgres`      |
| Type                  | Infrastructure Module               |
| Module key            | `Modules.EVENT_BUS` (`"event_bus"`) |
| Registered by default | No                                  |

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
        jobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        },
      },
    },
  ],
})
```

Then run `npx medusa db:migrate` to create the `event_bus_message` table.

Events are delivered by instances whose `workerMode` is `worker` or `shared`.

## Configuration

| Option                | Type                                            | Description                                                                                                                                                                      | Default                                |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `concurrency`         | `number`                                        | How many events an instance delivers at once.                                                                                                                                    | `10`                                   |
| `pollIntervalMs`      | `number`                                        | How often an idle instance checks for due events, in milliseconds. Not used in idle mode.                                                                                        | `1000`                                 |
| `idlePollIntervalMs`  | `number`                                        | Turns on [idle mode](#idle-mode) and sets how often an idle instance checks for due events, in milliseconds. Set it above your database's suspend delay.                         | None: idle mode is off                 |
| `notifier`            | `{ type: "redis", url: string }`                | Wakes the delivering instances when an event is emitted on an instance that doesn't deliver. Losing a wake only delays delivery to the next poll.                                | None: wake-ups stay within an instance |
| `database`            | `{ clientUrl, schema?, driverOptions?, pool? }` | Stores events in a [database of their own](#separate-database) instead of the application's.                                                                                     | The application's database             |
| `subscriberTimeoutMs` | `number`                                        | How long a subscriber may run before its attempt counts as failed, in milliseconds.                                                                                              | `60000`                                |
| `jobOptions`          | `{ attempts?, backoff?, delay?, priority? }`    | Defaults for every emitted event. `backoff` is a number of milliseconds, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`. Options passed to `emit` override them. | `{ attempts: 1 }`                      |

## Emit options

The provider reads the same emit options as `@medusajs/event-bus-redis`, with the same meaning:

| Option                           | Description                                                                                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attempts`, `backoff`            | How many times subscribers are attempted, and how long to wait between attempts. Only the subscribers that failed run again.                                                                                     |
| `delay`                          | Milliseconds to wait before the event can be delivered. For a grouped event, counted from the group's release.                                                                                                   |
| `priority`                       | From `1` to `EventPriority.LOWEST`. A lower number is delivered first. Defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` for `internal` events.                                                     |
| `jobId`, `deduplication: { id }` | Drops the event while an earlier one with the same id is still pending. Once that one is delivered or dead, the id is accepted again. Longer deduplication windows (`ttl`) and debounce modes are not supported. |
| `orderingKey`                    | Delivers the events that share this key one at a time, in order. Only this provider reads it. See [Ordering](#ordering).                                                                                         |

Other BullMQ options, such as `removeOnComplete`, are ignored with a warning.

Grouped events (emitted with `metadata.eventGroupId`) are stored until `releaseGroupedEvents` makes them deliverable or `clearGroupedEvents` removes them. A group that is never released or cleared is removed after 24 hours, or after `groupedEventsTTL` seconds if that is longer.

## Switching from another event bus

To switch from `@medusajs/medusa/event-bus-redis` or `@medusajs/medusa/event-bus-local`, replace the event bus module's `resolve` in `medusa-config.ts`, move `jobOptions` over (keeping `attempts`, `backoff`, `delay` and `priority`), and run `npx medusa db:migrate`. Subscribers, emit calls, interceptors, in-process subscribers and grouped events need no change.

The Redis provider's other options (`redisUrl`, `queueName`, `queueOptions`, `workerOptions`) don't apply. Set `concurrency` in place of `workerOptions.concurrency`.

Events still queued in the Redis provider's queue when you switch, such as delayed payment webhooks, are moved over by `db:migrate`. On the first `db:migrate` that loads this provider, the `move-redis-event-bus-jobs` migration script reads the waiting, prioritized and delayed jobs of the queue at `projectConfig.redisUrl` (queue `events-queue`, the Redis provider's default), stores them here with their remaining delay, attempts made and completed subscribers, and removes them from Redis. Stop the instances running the Redis provider before you migrate: events they emit or deliver afterwards aren't moved. Jobs that already failed, jobs being processed, unreleased groups, and queues with another name or Redis URL aren't moved.

What behaves differently from the Redis provider:

| Behavior                        | Redis provider                                        | Postgres provider                                                                 |
| ------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `orderingKey`                   | Ignored                                               | Events of a key are delivered one at a time, in order. See [Ordering](#ordering). |
| A delivery that fails for good  | Removed                                               | Kept 30 days as a [dead letter](#dead-letters), which can be retried.             |
| Deduplication                   | Lasts until the event is delivered, or for `ttl`      | Lasts until the event is delivered or dead. `ttl` and debounce modes are ignored. |
| A subscriber that runs too long | Runs to completion, and holds up the worker           | Fails its attempt after `subscriberTimeoutMs`, which is retried like any failure. |
| Unreleased groups               | Removed after `groupedEventsTTL` (default 10 minutes) | Removed after 24 hours, or after `groupedEventsTTL` if that is longer.            |

Coming from the local provider, events are also stored and survive restarts, delivered by `worker` and `shared` instances only, retried with `attempts` and `backoff`, and ordered by `priority`. Deduplication applies, and a message's own `options` override the emit's, which the local provider ignores.

## Ordering

Events emitted with the same `orderingKey`, such as a product's ID, are delivered one at a time, in the order the event bus received them, across all instances. Events without a key are delivered in parallel, in no set order.

```ts
await eventBus.emit({
  name: "product.updated",
  data: { id: product.id },
  options: { orderingKey: product.id },
})
```

- An event that is retrying or delayed holds back the later events of its key.
- An event that becomes a dead letter lets its key continue. Retrying it puts it at the end of its key.
- Events emitted at the same time with the same key can be received in either order.
- A grouped event joins its key when its group is released, not when it is emitted.

## Idle mode

For databases that suspend when unused, such as Neon's scale to zero, set `idlePollIntervalMs`:

```ts
{
  resolve: "@medusajs/medusa/event-bus-postgres",
  options: {
    idlePollIntervalMs: 10 * 60 * 1000,
    notifier: { type: "redis", url: process.env.REDIS_URL },
  },
}
```

With no event pending, an instance runs no query until one of these happens:

- An event is emitted on the same instance.
- A wake arrives through `notifier`, for an event emitted on another instance.
- The next event that is scheduled for later, such as a delayed event or a retry, is due.
- `idlePollIntervalMs` passes.

Each time, the instance delivers every event that is due, not only the one that woke it. Maintenance, such as removing old dead letters, runs only while the database is in use, and at least every 12 hours.

An event emitted on a `server` instance reaches a `worker` instance only through `notifier` or the next poll. Deployments with separate server and worker instances should set `notifier`.

## Separate database

To keep event traffic off the application's database, give the module a database of its own with the `database` option, as for any module:

```ts
{
  resolve: "@medusajs/medusa/event-bus-postgres",
  options: {
    database: { clientUrl: process.env.EVENT_BUS_DATABASE_URL },
  },
}
```

`npx medusa db:migrate` creates the `event_bus_message` table in that database, and every instance stores and delivers events there.

## Metrics

The provider records these metrics through OpenTelemetry. They're exported when the application registers a meter provider, for example with `metricReaders` passed to `registerOtel` in `instrumentation.ts`.

| Metric                        | Type                                                   | Attributes                                                        |
| ----------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- |
| `event_bus.deliveries`        | Counter                                                | `event_name`, `subscriber_id`, `outcome` (`success` or `failure`) |
| `event_bus.delivery.duration` | Histogram, in ms                                       | `event_name`, `subscriber_id`                                     |
| `event_bus.dead_letters`      | Counter                                                | `event_name`                                                      |
| `event_bus.queue.depth`       | Gauge                                                  | `event_name`, `status` (`pending`, `waiting` or `dead`)           |
| `event_bus.queue.lag`         | Gauge, in ms: how long the oldest due event has waited | `event_name`                                                      |

Queue depth and lag are sampled while delivering, at most every 15 seconds, so reading them never queries the database.

## Dead letters

An event whose subscribers still fail after its last attempt is kept for 30 days. List and retry dead letters from the module's service:

```ts
const eventBus = container.resolve(Modules.EVENT_BUS)

const deadLetters = await eventBus.listDeadLetters({
  eventName: "order.placed",
})
await eventBus.retryDeadLetters(deadLetters.map((deadLetter) => deadLetter.id))
```

A retry runs only the subscribers that had not succeeded.

## Resources

- [Event Module](https://docs.medusajs.com/resources/infrastructure-modules/event)
- [Events and Subscribers](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers)
