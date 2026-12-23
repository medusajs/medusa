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
  @medusajs/event-bus-redis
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

Redis Event Bus Module for Medusa: a production-ready event bus that queues events and runs subscribers with [BullMQ](https://bullmq.io/) on top of Redis. Use it in production instead of the default local event bus, especially when running multiple Medusa instances or separate server and worker processes. It ships with `@medusajs/medusa` and is registered as `@medusajs/medusa/event-bus-redis`.

## At a glance

| | |
| --- | --- |
| Package | `@medusajs/event-bus-redis` |
| Type | Infrastructure Module |
| Module key | `Modules.EVENT_BUS` (`"event_bus"`) |
| Registered by default | No (registered automatically on Medusa Cloud when `REDIS_URL` is set, and as `event_bus_redis_queue` to move its queue when the event bus is the Postgres one) |

## Installation

No installation needed. The module ships with `@medusajs/medusa`. You need a running Redis server.

## Usage

Register the module in `medusa-config.ts`:

```ts
import { defineConfig } from "@medusajs/framework/utils"

module.exports = defineConfig({
  // ...
  modules: [
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl: process.env.EVENTS_REDIS_URL,
      },
    },
  ],
})
```

## Configuration

| Option | Type | Description | Default |
| --- | --- | --- | --- |
| `redisUrl` | `string` | Redis connection URL. Required: the module throws on startup without it. | - |
| `redisOptions` | `RedisOptions` | [ioredis client options](https://redis.github.io/ioredis/interfaces/CommonRedisOptions.html), merged into the connection options. | `{}` |
| `queueName` | `string` | Name of the BullMQ queue. | `"events-queue"` |
| `queueOptions` | `Omit<QueueOptions, "connection">` | [BullMQ queue options](https://api.docs.bullmq.io/interfaces/v5.QueueOptions.html). | `{}` |
| `workerOptions` | `Omit<WorkerOptions, "connection">` | [BullMQ worker options](https://api.docs.bullmq.io/interfaces/v5.WorkerOptions.html), such as `concurrency`. | `{}` |
| `jobOptions` | `JobsOptions` | Default [BullMQ job options](https://api.docs.bullmq.io/interfaces/v5.BaseJobOptions.html) applied to every emitted event, such as `removeOnComplete` and `removeOnFail`. Options passed to `emit` override them. | `{}` |
| `moveQueuedEvents` | `boolean \| { intervalMs?, windowMs?, batchSize? }` | Moves the events left in the queue to the application's event bus instead of delivering them. See [Moving the queue to another event bus](#moving-the-queue-to-another-event-bus). | - |

## Moving the queue to another event bus

When you switch to an event bus that can import another one's events, such as `@medusajs/medusa/event-bus-postgres`, keep this module registered under its own key with `moveQueuedEvents`:

```ts
module.exports = defineConfig({
  modules: [
    { resolve: "@medusajs/medusa/event-bus-postgres" },
    {
      key: "event_bus_redis_queue",
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl: process.env.EVENTS_REDIS_URL,
        moveQueuedEvents: true,
      },
    },
  ],
})
```

It starts no worker. Its `worker` and `shared` instances move the queued events at start and then every `intervalMs` (1 minute), until `windowMs` (5 minutes) passes without a move that found events or failed, so the events that instances still on this module add during a rolling deploy are moved too. If you had set `queueName` or `queueOptions.prefix`, set the same ones here. Remove the module once the queue is empty.

- Each job is removed from the queue before it's moved, so a job one of this module's workers takes meanwhile stays with that worker and isn't moved. Removed jobs are kept in Redis until the new event bus has stored them, so a move that fails or stops loses nothing: the next one stores them first.
- An event can still be delivered twice: when a worker finishes a job in the moment between the move reading it and removing it, or when a move stops right after the new event bus stored a batch and that batch is delivered before the next move stores it again.
- Grouped events that weren't released yet, such as those of a workflow still running on an instance of this module, aren't moved.
- Jobs that failed for good stay in Redis. They don't become dead letters of the new event bus.

On Medusa Cloud, `defineConfig` registers it as `event_bus_redis_queue` when `REDIS_URL` is set and the event bus is the Postgres one and `MEDUSA_CLOUD_MOVE_REDIS_EVENT_BUS_QUEUE` is `true`.

## Resources

- [Redis Event Module](https://docs.medusajs.com/resources/infrastructure-modules/event/redis)
- [Event Module](https://docs.medusajs.com/resources/infrastructure-modules/event)
- [Events and Subscribers](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers)
