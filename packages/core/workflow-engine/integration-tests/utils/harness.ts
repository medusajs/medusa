import { Backend, RealClockHub } from "../../src/__tests__/__fixtures__/harness"
import { fromPg, PostgresStore } from "../../src/store/postgres"
import { createTestDatabase } from "./database"

/**
 * The fault-injection harness over Postgres. The store's clock is the
 * database's, so time passes for real.
 */
export async function postgresBackend(): Promise<Backend> {
  const database = await createTestDatabase()
  const store = new PostgresStore({ client: fromPg(database.pool) })
  const clocks = new RealClockHub()
  let now = Date.now()

  return {
    name: "postgres",
    store,
    now: () => now,
    inspect: async () => {
      const [{ rows: clock }, { rows: leases }, { rows: timers }, [runs]] =
        await Promise.all([
          database.pool.query(`SELECT now() AS now`),
          database.pool.query(
            `SELECT id, lease_owner, lease_token, lease_expires_at
             FROM workflow_run`
          ),
          database.pool.query(
            `SELECT id, kind, run_id, due_at FROM workflow_timer`
          ),
          store.queryRuns({}, { withSteps: true, limit: 10_000 }),
        ])
      now = new Date(clock[0].now).getTime()
      const leaseOf = new Map(leases.map((row) => [row.id, row]))
      return {
        now,
        runs: runs.map((run) => {
          const lease = leaseOf.get(run.id)
          return {
            ...run,
            steps: run.steps ?? [],
            lease: lease?.lease_token
              ? {
                  owner: lease.lease_owner,
                  expiresAt: new Date(lease.lease_expires_at).getTime(),
                }
              : null,
          }
        }),
        timers: timers.map((row) => ({
          id: row.id,
          kind: row.kind,
          runId: row.run_id,
          dueAt: new Date(row.due_at),
        })),
      }
    },
    advance: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    clock: (instance) => clocks.view(instance),
    setSkew: (instance, skewMs) => clocks.setSkew(instance, skewMs),
    kill: (instance) => clocks.kill(instance),
    close: async () => {
      clocks.killAll()
      // Killed instances may still have queries in flight.
      await new Promise((resolve) => setTimeout(resolve, 50))
      await database.drop()
    },
  }
}
