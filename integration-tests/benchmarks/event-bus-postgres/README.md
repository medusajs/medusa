# Postgres event bus benchmark

Drives `@medusajs/event-bus-postgres` at a fixed rate and reports, every few seconds and for the whole run:

- emit latency (p50, p95, p99), timed around `emit()` on a `server` instance
- delivery lag (p50, p95, p99), from the emit call to the first subscriber starting
- for the whole run, emit latency and delivery lag also from when each event was due, and how far behind its schedule the emitter fell, so an overloaded emitter doesn't hide its delays
- the backlog (pending and queued rows), table size (`pg_total_relation_size`), live and dead tuples, and autovacuum runs of `event_bus_message`
- the latency of a probe query on the application's database, as a stand-in for storefront traffic
- after the run: events lost, delivered twice, still undelivered when the drain timed out, or kept as dead letters

Dispatching instances (`worker` mode) run one per child process, as separate app instances would. It's not a package and isn't published: it runs the built provider from the monorepo.

## Running it

Build the provider first (`yarn workspace @medusajs/event-bus-postgres build`), then from this folder:

```bash
node -r ts-node/register/transpile-only bench.ts \
  --database-url postgres://postgres@localhost/event_bus_bench_app \
  --redis-url redis://localhost:6379 \
  --scenario baseline \
  --out results.json
```

- **Same database (default):** events are stored in `--database-url`.
- **Separate database:** add `--events-database-url <url>`. Events are stored there, and the probe still runs on `--database-url`.
- **Scenarios:** `baseline` emits unordered events, and `hot-key` puts every event on one ordering key. `--ordering-keys <n>` spreads the events over `n` keys instead.
- **Defaults:** 750 events a second (ten times the busiest tenant's peak) for 60 seconds, 2 workers, 2 subscribers of 5 ms each, and the provider's default `concurrency` and `pollIntervalMs`. `--help` lists every option.

The benchmark runs the provider's migrations on the events database, after checking it. It refuses to start if `event_bus_message` holds other events, because its dispatchers would claim and drop them: use a database no app uses (on Neon, a dedicated branch or project). Rows from an earlier run need `--reset`, and every run deletes its own rows at the end.

For a hosted database, run the benchmark from a machine close to it: the numbers include the network round trips.

## Reading the results

- **Delivery lag:** with `--redis-url`, workers are woken on each emit. Without it, an event waits for the next poll, which adds up to `--poll-interval-ms` (1000 by default).
- **Hot key:** events of one key are delivered one at a time, so a key's throughput is about `1 / (subscriber time + the delivery's own statements)`. Above that, the backlog and the lag grow for as long as the load lasts. Compare runs with `--subscriber-ms 0` to separate the two.
- **Dead tuples:** every delivered row leaves a dead tuple until autovacuum runs, so their peak follows the autovacuum settings and naptime. Table size should level off once vacuum reuses the space.
