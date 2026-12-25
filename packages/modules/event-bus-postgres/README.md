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

| Option                      | Type                                            | Description                                                                                                                                                                      | Default                                |
| --------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `concurrency`               | `number`                                        | How many events an instance delivers at once.                                                                                                                                    | `10`                                   |
| `pollIntervalMs`            | `number`                                        | How often an idle instance checks for due events, in milliseconds. Not used in idle mode.                                                                                        | `1000`                                 |
| `idlePollIntervalMs`        | `number`                                        | Turns on [idle mode](#idle-mode) and sets how often an idle instance checks for due events, in milliseconds. Set it above your database's suspend delay.                         | None: idle mode is off                 |
| `notifier`                  | `{ type: "redis", url: string }`                | Wakes the delivering instances when an event is emitted on an instance that doesn't deliver. Losing a wake only delays delivery to the next poll.                                | None: wake-ups stay within an instance |
| `database`                  | `{ clientUrl, schema?, driverOptions?, pool? }` | Stores events in a [database of their own](#separate-database) instead of the application's.                                                                                     | The application's database             |
| `subscriberTimeoutMs`       | `number`                                        | How long a subscriber may run before its attempt counts as failed, in milliseconds.                                                                                              | `60000`                                |
| `deadLetterRetentionDays`   | `number`                                        | How many days dead letters are kept before they are deleted.                                                                                                                     | `30`                                   |
| `deliveredRetentionMinutes` | `number`                                        | How many minutes [delivered events](#delivered-events) are kept, for debugging.                                                                                                  | `0`: deleted once delivered            |
| `orderingLockTimeoutMs`     | `number`                                        | How long an emit, group release or dead-letter retry waits for the lock of its events' [ordering keys](#ordering), in milliseconds, before it fails.                             | `5000`                                 |
| `orderingHoldTimeoutMs`     | `number`                                        | How long an event with an [ordering key](#ordering) waits for a subscriber that ran past `subscriberTimeoutMs` to return, in milliseconds, before its key continues without it.  | Until the subscriber returns           |
| `jobOptions`                | `{ attempts?, backoff?, delay?, priority? }`    | Defaults for every emitted event. `backoff` is a number of milliseconds, `{ type: "fixed", delay }` or `{ type: "exponential", delay }`. Options passed to `emit` override them. | `{ attempts: 1 }`                      |

## Emit options

The provider reads the same emit options as `@medusajs/event-bus-redis`, with the same meaning:

| Option                           | Description                                                                                                                                                                                                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attempts`, `backoff`            | How many times subscribers are attempted, and how long to wait between attempts. Only the subscribers that failed run again.                                                                                                                        |
| `delay`                          | Milliseconds to wait before the event can be delivered, at most one year (a longer delay is lowered with a warning). For a grouped event, the wait starts when its group is released, and is at most about 24 days.                                 |
| `priority`                       | From `1` to `EventPriority.LOWEST`. A lower number is delivered first, strictly: under steady load, higher numbers wait. Defaults to `EventPriority.DEFAULT`, or `EventPriority.LOWEST` for `internal` events.                                      |
| `jobId`, `deduplication: { id }` | Drops the event while an earlier one with the same id is still pending, or queued behind its ordering key. Once that one is delivered or dead, the id is accepted again. Longer deduplication windows (`ttl`) and debounce modes are not supported. |
| `orderingKey`                    | Delivers the events that share this key one at a time, in order. Only this provider reads it. See [Ordering](#ordering).                                                                                                                            |
| `deleteOnDelivery`               | Deletes the event once it's delivered, whatever the `deliveredRetentionMinutes`. Only this provider reads it. See [Delivered events](#delivered-events).                                                                                            |

Other BullMQ options, such as `removeOnComplete`, are ignored with a warning. `removeOnFail` is ignored without one, since Medusa sets it on payment webhook events: failed events are always kept as [dead letters](#dead-letters).

Grouped events (emitted with `metadata.eventGroupId`) are stored until `releaseGroupedEvents` makes them deliverable or `clearGroupedEvents` removes them. A group expires after 24 hours, or after `groupedEventsTTL` seconds if that is longer (at most one year). An expired group can't be released, and is removed within the hour.

## Switching from another event bus

To switch from `@medusajs/medusa/event-bus-redis` or `@medusajs/medusa/event-bus-local`, replace the event bus module's `resolve` in `medusa-config.ts`, move `jobOptions` over (keeping `attempts`, `backoff`, `delay` and `priority`), and run `npx medusa db:migrate`. Subscribers, emit calls, interceptors, in-process subscribers and grouped events need no change.

The Redis provider's other options (`redisUrl`, `queueName`, `queueOptions`, `workerOptions`) don't apply. Set `concurrency` in place of `workerOptions.concurrency`.

### Events still queued in the old event bus

Switching doesn't move the events the old event bus still holds, such as delayed payment webhooks or events waiting for a retry. Drain it first:

1. Stop emitting to the old event bus: scale down the instances that serve traffic, or put the store in maintenance.
2. Let the old event bus's `worker` or `shared` instances deliver what's queued. For the Redis provider, wait until the BullMQ queue (`RedisEventBusService:events-queue` by default) has no waiting, delayed, prioritized or active jobs. Delayed events and retries are only delivered once their delay ends, so wait for those too.
3. Deploy with this provider and run `npx medusa db:migrate`.

The local provider keeps nothing between restarts, so there is nothing to drain.

Coming from the Redis provider, you can instead keep it registered in drain mode next to this one (`drainOnly`, see the `@medusajs/event-bus-redis` README). Its workers then deliver the jobs left in its queue with this provider's subscribers, including those that instances still on the Redis provider add while the deploy rolls out, while new events come here. It stops after 10 minutes by default (`durationMs`), and logs how many events it left, such as events delayed past then.

On Medusa Cloud, the platform handles the switch: `MEDUSA_CLOUD_EVENT_BUS` (`postgres` or `redis`) picks the event bus, and with `MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE=redis` and `REDIS_URL` set, `defineConfig` registers the Redis provider in drain mode as `event_bus_redis_drain`. Nothing is drained by default: set it for the switch, and remove it once the queue is drained.

### What behaves differently

From the Redis provider:

| Behavior                        | Redis provider                                        | Postgres provider                                                                 |
| ------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `orderingKey`                   | Ignored                                               | Events of a key are delivered one at a time, in order. See [Ordering](#ordering). |
| A delivery that fails for good  | Removed                                               | Kept 30 days as a [dead letter](#dead-letters), which can be retried.             |
| Deduplication                   | Lasts until the event is delivered, or for `ttl`      | Lasts until the event is delivered or dead. `ttl` and debounce modes are ignored. |
| A subscriber that runs too long | Runs to completion, and holds up the worker           | Fails its attempt after `subscriberTimeoutMs`, which is retried like any failure. |
| Unreleased groups               | Removed after `groupedEventsTTL` (default 10 minutes) | Removed after 24 hours, or after `groupedEventsTTL` if that is longer.            |

From the local provider, events are also stored and survive restarts, delivered by `worker` and `shared` instances only, retried with `attempts` and `backoff`, and ordered by `priority`. Deduplication applies, and a message's own `options` override the emit's, which the local provider ignores. Interceptors run when an event is emitted, before its delay, where the local provider runs them at delivery.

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
- When a subscriber runs past `subscriberTimeoutMs`, its key's next event waits until it returns. If it succeeds late, it isn't run again; otherwise its attempt fails. The instance renews the event's lease meanwhile, so a subscriber that never returns holds back its key until the instance stops, which records the failed attempt. Set `orderingHoldTimeoutMs` to let the key continue sooner; its next event can then overlap with the subscriber that still runs.
- An event that becomes a dead letter lets its key continue. Retrying it puts it at the end of its key.
- Events emitted at the same time with the same key can be received in either order.
- A grouped event joins its key when its group is released, not when it is emitted.
- Order within a key wins over `priority`: a key's next event waits for the one before it, whatever their priorities. `priority` orders the events of different keys, and events without a key.
- `orderingKey` can't be a `jobOptions` default, which would deliver every event one at a time. One set there is ignored with a warning. `null` sets no key, also over one passed to `emit`.
- A key is a string of 1 to 512 characters. Any other value fails the emit.

A keyed emit runs in a `read committed` transaction that locks its keys, about five round trips to the database instead of one, or seven when it has several keys or the lock is taken. Events without a key are unaffected. It waits at most `orderingLockTimeoutMs` (5 seconds) for all of its locks, which a hot key's other emits and deliveries hold briefly, and fails with an error past it, so a hot key can't hold the application's connections for long. One transaction locks at most 500 keys: an emit, release or retry with more is split into transactions by key. Once part of a call is stored, the rest waits up to three times as long. If it still fails, the earlier part stays stored and is delivered, so emitting everything again duplicates it. A group release that fails can be repeated: it takes only the rows that are left. A key delivers about one event per subscriber run plus its own statements; the load benchmark's `hot-key` scenario (`integration-tests/benchmarks/event-bus-postgres`) measures it.

### Deploying and rolling back

Versions up to 2.25.3 don't know ordering keys. During a rolling deploy, an instance on one of them ignores the `orderingKey` of the events it emits, and a worker on one doesn't start a key's next event after delivering its current one. A worker on the new version picks such keys up within about a minute, or, in idle mode, once the database is in use again. To avoid both, start setting `orderingKey` after every instance runs the new version.

Before rolling back, stop emitting with ordering keys and let the queued events drain. Older workers never deliver queued events, and the migration can't be reverted while there are any. If you can't wait, give up their order:

```sql
UPDATE event_bus_message
SET status = 'pending', ordering_key = NULL, ordering_seq = NULL
WHERE status = 'queued';
```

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
| `event_bus.queue.depth`       | Gauge                                                  | `event_name`, `status` (`pending`, `queued` or `dead`)            |
| `event_bus.queue.lag`         | Gauge, in ms: how long the oldest due event has waited | `event_name`                                                      |

Queue depth and lag are sampled while delivering, pending events at most every 15 seconds, and events queued behind their ordering key and dead letters every 5 minutes, so reading them never queries the database. In idle mode, one more sample follows about 15 seconds after a burst, unless the queue is empty. One instance samples at a time: the others skip their turn and keep their last sample, and a sample that takes longer than a second is cut off. They describe the whole queue, so every delivering instance reports the same values: aggregate them across instances with `max`, not `sum`.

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

You can also manage them in the Medusa Admin, under Settings → Events. It lists failed events with the error of each subscriber, retries or discards them, and shows the queue and the registered subscribers. An event stays failed there when all its failed subscribers are no longer registered. When only some are, the retry warns that those will never handle it. It also warns when a subscriber without a `subscriberId` failed and the server doesn't register it, since an event with no subscriber left on your workers either is deleted. The `ready` state in the admin and its API is a `pending` event that is due; the `queued` status of the [queue metrics](#metrics) is the admin's Blocked.

With the RBAC Module installed, viewing needs the `event:read` policy, retrying `event:update`, and discarding `event:delete`. Event data is hidden except for IDs, booleans and empty values; revealing it needs `event_payload:read`, and is recorded in the audit logs when the Audit Module is installed. The stack traces of subscribers' errors need `event_payload:read` too. Their messages are shown as they are to anyone with `event:read`, so don't put secrets in them.

## Delivered events

By default, an event is deleted once its subscribers handled it. To see what your application emitted while you debug, keep delivered events for a number of minutes with `deliveredRetentionMinutes`:

```ts
{
  resolve: "@medusajs/medusa/event-bus-postgres",
  options: {
    deliveredRetentionMinutes: 60,
  },
}
```

The Medusa Admin lists them under Settings → Events → Delivered, with the subscribers that ran, the errors of the last failed attempt, and the payload, behind the same policies as failed events. From the module's service, use `listAndCountDeliveredEvents` and `retrieveDeliveredEvent`. They can't be delivered again.

- Expired events are no longer listed, and are deleted every 5 minutes. In idle mode, they can stay in the table until the database is in use again, and at most about 12 hours.
- An event that no subscriber is registered for, that is dropped as a duplicate, or whose group is cleared isn't delivered, so it isn't kept.
- Kept events hold their data and metadata in plain text. Emit an event with `deleteOnDelivery: true` to delete it once it's delivered, such as one that holds a token. Medusa does so for `auth.password_reset` and `auth.verification_requested`. If its delivery fails for good, it's still kept as a [dead letter](#dead-letters).
- Each kept event takes about 0.7 KB with a small payload, and about 50% more write traffic than one that is deleted. On a busy store, keep the period short and apply the settings in [Database maintenance](#database-maintenance).

Before reverting the migration that added this, turn `deliveredRetentionMinutes` off and delete the kept events, since the older table doesn't accept them:

```sql
DELETE FROM event_bus_message WHERE status = 'delivered';
```

## Database maintenance

Every event is inserted, updated when it is claimed, and deleted (or updated again, with `deliveredRetentionMinutes`) once delivered, so `event_bus_message` accumulates dead tuples quickly under load. Postgres's default autovacuum settings react late on such a table, more so the more delivered events it keeps, and a long-running transaction elsewhere on the database (a report, `pg_dump`) holds vacuum back, which slows claims down. On a busy store, vacuum the table more often:

```sql
ALTER TABLE event_bus_message SET (
  autovacuum_vacuum_scale_factor = 0.01,
  autovacuum_vacuum_threshold = 1000
);
```

## Resources

- [Event Module](https://docs.medusajs.com/resources/infrastructure-modules/event)
- [Events and Subscribers](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers)
