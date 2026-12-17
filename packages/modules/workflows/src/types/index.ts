import type { RecoveryConfig } from "@medusajs/workflow-engine"

export type WorkflowsNotifierOptions = { type: "redis"; url: string }

export type WorkflowsModuleOptions = {
  /**
   * Where runs are stored. Defaults to "postgres" when the app has a database
   * connection, "memory" otherwise. "postgres" without a database connection
   * fails on start. "memory" suits a single instance, such as in development:
   * runs are lost when the process stops and are not recovered after a crash.
   */
  store?: "postgres" | "memory"
  /**
   * Identifies this process in leases and heartbeats. Defaults to a new id
   * per process.
   */
  instanceId?: string
  /**
   * How often idle workers look for due work. Defaults to 1000 ms, or
   * 30000 ms with a notifier, when polling only catches lost wake-ups.
   */
  pollIntervalMs?: number
  /**
   * How often idle workers look for due work while the notifier is set but
   * Redis is unreachable, instead of `pollIntervalMs`. Set it when a long
   * `pollIntervalMs` relies on the notifier for wake-ups between instances.
   */
  fallbackPollIntervalMs?: number
  /**
   * How often a caller waiting for a run that executes on another instance
   * checks the database, in case the notifier's message is lost. Defaults
   * to the poll interval.
   */
  handlePollIntervalMs?: number
  /**
   * Lets the database go idle when there is no workflow work, for databases
   * that suspend when unused (such as Neon's scale to zero). Workers ask the
   * database when the next timer or schedule is due and sleep until then,
   * cleanup runs only while the database is in use (at least every 12
   * hours), and grouped events are republished only after a failure to
   * publish them. Pair it with `recovery: false` and a long
   * `pollIntervalMs`: heartbeats and polls otherwise keep the database busy.
   */
  quietWhenIdle?: boolean
  /**
   * Sends the engine's statements as named prepared statements, so Postgres
   * plans each once per connection. Off by default: behind a connection
   * pooler in transaction mode, the pooler must support protocol-level
   * prepared statements, such as PgBouncer 1.21+ with
   * `max_prepared_statements` set.
   */
  preparedStatements?: boolean
  /**
   * Faster wake-ups between instances. Polling is used when not set.
   */
  notifier?: WorkflowsNotifierOptions
  /**
   * Heartbeats and resuming runs of instances that died. On by default with
   * the Postgres store. `leaseTtlMs` is how long an instance may go without
   * a heartbeat before another instance takes over its runs. With `false`,
   * a run whose instance stopped mid-run is cancelled and compensated once
   * its 24-hour lease expires.
   */
  recovery?: false | RecoveryConfig
  /**
   * Runs one instance takes on at once from timers and schedules.
   */
  maxConcurrentRuns?: number
  /**
   * How long shutdown waits for running steps before handing runs over.
   * Defaults to 10 seconds.
   */
  shutdownGraceMs?: number
}
