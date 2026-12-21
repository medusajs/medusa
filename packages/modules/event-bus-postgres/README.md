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

| Option                    | Type                                            | Description                                                                                                                                                                      | Default                                |
| ------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `concurrency`             | `number`                                        | How many events an instance delivers at once.                                                                                                                                    | `10`                                   |
| `pollIntervalMs`          | `number`                                        | How often an idle instance checks for due events, in milliseconds. Not used in idle mode.                                                                                        | `1000`                                 |
| `idlePollIntervalMs`      | `number`                                        | Turns on [idle mode](#idle-mode) and sets how often an idle instance checks for due events, in milliseconds. Set it above your database's suspend delay.                         | None: idle mode is off                 |
| `notifier`                | `{ type: "redis", url: string }`                | Wakes the delivering instances when an event is emitted on an instance that doesn't deliver. Losing a wake only delays delivery to the next poll.                                | None: wake-ups stay within an instance |
| `database`                | `{ clientUrl, schema?, driverOptions?, pool? }` | Stores events in a [database of their own](#separate-database) instead of the application's.                                                                                     | The application's database             |
| `subscriberTimeoutMs`     | `number`                                        | How long a subscriber may run before its attempt counts as failed, in milliseconds.                                                                                              | `60000`                                |
| `deadLetterRetentionDays` | `number`                                        | How many days dead letters are kept before they are deleted.                                                                                                                     | `30`                                   |
| `jobOptions`              | `{ attempts?, backoff?, delay?, priority? }`    | Defaults for every emitted event. `backoff` is a number of milliseconds, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`. Options passed to `emit` override them. | `{ attempts: 1 }`                      |
| `moveRedisQueue`          | `{ redisUrl?, redisOptions?, queueName?, prefix? }` or `false` | Where `db:migrate` reads the Redis provider's queue after a switch, or `false` to skip the move. See [Moving the Redis provider's queued events](#moving-the-redis-providers-queued-events). | The Redis provider's defaults |

## Emit options

The provider reads the same emit options as `@medusajs/event-bus-redis`, with the same meaning:

| Option                           | Description                                                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attempts`, `backoff`            | How many times subscribers are attempted, and how long to wait between attempts. Only the subscribers that failed run again.                                                                                        |
| `delay`                          | Milliseconds to wait before the event can be delivered, at most one year (a longer delay is lowered with a warning). For a grouped event, the wait starts when its group is released, and is at most about 24 days. |
| `priority`                       | From `1` to `EventPriority.LOWEST`. A lower number is delivered first, strictly: under steady load, higher numbers wait. Defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` for `internal` events.      |
| `jobId`, `deduplication: { id }` | Drops the event while an earlier one with the same id is still pending. Once that one is delivered or dead, the id is accepted again. Longer deduplication windows (`ttl`) and debounce modes are not supported.    |

Other BullMQ options, such as `removeOnComplete`, are ignored with a warning.

Grouped events (emitted with `metadata.eventGroupId`) are stored until `releaseGroupedEvents` makes them deliverable or `clearGroupedEvents` removes them. A group expires after 24 hours, or after `groupedEventsTTL` seconds if that is longer (at most one year). An expired group can't be released, and is removed within the hour.

## Switching from another event bus

To switch from `@medusajs/medusa/event-bus-redis` or `@medusajs/medusa/event-bus-local`, replace the event bus module's `resolve` in `medusa-config.ts`, move `jobOptions` over (keeping `attempts`, `backoff`, `delay` and `priority`), and run `npx medusa db:migrate`. Subscribers, emit calls, interceptors, in-process subscribers and grouped events need no change.

The Redis provider's other options (`redisUrl`, `queueName`, `queueOptions`, `workerOptions`) don't apply. Set `concurrency` in place of `workerOptions.concurrency`.

### Moving the Redis provider's queued events

Events still queued in the Redis provider's queue when you switch, such as delayed payment webhooks, are moved over by `db:migrate`. On the first `db:migrate` that loads this provider, the `move-redis-event-bus-jobs` migration script reads the waiting, prioritized and delayed jobs of the Redis provider's queue, stores them here with their remaining delay, attempts made and completed subscribers, in the order they were added, and removes them from Redis. Its log names the queue and the Redis host it read.

It reads the queue `events-queue` with the prefix `RedisEventBusService` (the Redis provider's defaults) from the first Redis URL set among `moveRedisQueue.redisUrl`, `EVENTS_REDIS_URL`, `projectConfig.redisUrl` and `REDIS_URL`. If the Redis provider used other settings, point the move at them with this provider's `moveRedisQueue` option:

```ts
{
  resolve: "@medusajs/medusa/event-bus-postgres",
  options: {
    moveRedisQueue: {
      redisUrl: process.env.OLD_EVENTS_REDIS_URL, // the Redis provider's `redisUrl`
      redisOptions: { family: 6 }, // its `redisOptions` (ioredis), if any
      queueName: "events-queue", // its `queueName`
      prefix: "RedisEventBusService", // its `queueOptions.prefix`
    },
  },
}
```

Before running `db:migrate`, scale down the instances that run the Redis provider in `worker` or `shared` mode. An event they take while the script runs stays theirs: the script deletes its copy here and logs a warning with how many.

If the script finds no Redis URL, or no queued events, it logs a warning saying where it looked, and is recorded as done. If it can't reach Redis, `db:migrate` fails with the reason: events not moved yet stay in Redis, and the next `db:migrate` resumes the move. To skip the move, set `moveRedisQueue: false` or the environment variable `MEDUSA_SKIP_REDIS_EVENT_BUS_MOVE=true`.

What the script doesn't move:

- Jobs that already failed, jobs being processed, and unreleased groups.
- Events that instances still running the Redis provider emit or retry after the script ran, as during a rolling deploy. The script runs once.

To move events after the script ran, or from another queue, run `moveRedisEventBusQueue` with `npx medusa exec ./src/scripts/move-redis-events.ts`. Its second argument takes the same settings as `moveRedisQueue`, and runs the move even when it's turned off:

```ts title="src/scripts/move-redis-events.ts"
import { ExecArgs } from "@medusajs/framework/types"
import { moveRedisEventBusQueue } from "@medusajs/medusa/event-bus-postgres"

export default async function moveRedisEvents({ container }: ExecArgs) {
  await moveRedisEventBusQueue(container, {
    redisUrl: process.env.EVENTS_REDIS_URL,
  })
}
```

Each batch is removed from Redis once it's stored, so a run that stops partway can be run again.

The move happens at `db:migrate`, before the new version serves traffic. If the deploy then fails and the old version keeps running on the Redis provider, the moved events wait here until a later deploy runs this provider. To go back to the Redis provider for good, deliver those events first: deploy this provider until the `event_bus_message` table has no pending rows.

### What behaves differently

From the Redis provider:

| Behavior                        | Redis provider                                        | Postgres provider                                                                 |
| ------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| A delivery that fails for good  | Removed                                               | Kept 30 days as a [dead letter](#dead-letters), which can be retried.             |
| Deduplication                   | Lasts until the event is delivered, or for `ttl`      | Lasts until the event is delivered or dead. `ttl` and debounce modes are ignored. |
| A subscriber that runs too long | Runs to completion, and holds up the worker           | Fails its attempt after `subscriberTimeoutMs`, which is retried like any failure. |
| Unreleased groups               | Removed after `groupedEventsTTL` (default 10 minutes) | Removed after 24 hours, or after `groupedEventsTTL` if that is longer.            |

From the local provider, events are also stored and survive restarts, delivered by `worker` and `shared` instances only, retried with `attempts` and `backoff`, and ordered by `priority`. Deduplication applies, and a message's own `options` override the emit's, which the local provider ignores. Interceptors run when an event is emitted, before its delay, where the local provider runs them at delivery.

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

An event emitted on a `server` instance reaches a `worker` instance only through `notifier` or the next poll. Deployments with separate server and worker instances should set `notifier`. While the notifier's Redis connection is down, wakes are lost and events from other instances wait for the next poll; each instance checks for due events once when the connection comes back. An instance that shuts down wakes another one, which takes over its retries and delayed events. After a crash there is no such wake: the events the instance was delivering, and retries only it knew about, can wait up to `idlePollIntervalMs`, so keep it as low as your database's suspend delay allows. A pass that fails, such as while the database resumes, is retried after a second, then with a backoff of up to a minute.

Anyone who can publish on the notifier's Redis can make instances query the database, and so keep a suspended database awake, though not add or change events. Keep that Redis private, behind a password or ACL.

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

`npx medusa db:migrate` creates the `event_bus_message` table in that database, and every instance stores and delivers events there. As for other modules, `EVENT_BUS_DATABASE_*` environment variables fill in settings the option leaves out, but setting them alone doesn't move the events: the `database` option must be set. With `database: { connection }`, an existing connection, instances deliver through that connection.

As for other modules, a database URL that isn't on `localhost` gets TLS without certificate verification (`ssl: { rejectUnauthorized: false }`) unless `driverOptions` says otherwise. To verify the events database's certificate, pass your own:

```ts
database: {
  clientUrl: process.env.EVENT_BUS_DATABASE_URL,
  driverOptions: {
    connection: {
      ssl: { rejectUnauthorized: true, ca: process.env.EVENT_BUS_DATABASE_CA },
    },
  },
},
```

## Metrics

The provider records these metrics through OpenTelemetry. They're exported when the application registers a meter provider, for example with `metricReaders` passed to `registerOtel` in `instrumentation.ts`.

| Metric                        | Type                                                   | Attributes                                                        |
| ----------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- |
| `event_bus.deliveries`        | Counter                                                | `event_name`, `subscriber_id`, `outcome` (`success` or `failure`) |
| `event_bus.delivery.duration` | Histogram, in ms, buckets at 100ms, 1s and 10s         | `event_name`                                                      |
| `event_bus.dead_letters`      | Counter                                                | `event_name`                                                      |
| `event_bus.queue.depth`       | Gauge                                                  | `event_name`, `status` (`pending` or `dead`)                      |
| `event_bus.queue.lag`         | Gauge, in ms: how long the oldest due event has waited | `event_name`                                                      |

Queue depth and lag are sampled while delivering, pending events at most every 15 seconds and dead letters every 5 minutes, so reading them never queries the database. In idle mode, one more sample follows about 15 seconds after a burst, unless the queue is empty. One instance samples at a time: the others skip their turn and keep their last sample, and a sample that takes longer than a second is cut off. They describe the whole queue, so every delivering instance reports the same values: aggregate them across instances with `max`, not `sum`.

`subscriber_id` is the subscriber's `subscriberId`. Subscribers in `src/subscribers` get a stable one. A subscriber registered with `subscribe()` without one is reported as `anonymous`.

## Dead letters

An event whose subscribers still fail after its last attempt is kept for `deadLetterRetentionDays` (30 by default). A dead letter stores the event's data and metadata and the error messages of its failed subscribers in plain text, so set the retention to what your data-retention policy allows. List and retry dead letters from the module's service:

```ts
import type { IPostgresEventBusService } from "@medusajs/medusa/event-bus-postgres"

const eventBus = container.resolve<IPostgresEventBusService>(Modules.EVENT_BUS)

const deadLetters = await eventBus.listDeadLetters({
  eventName: "order.placed",
})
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
