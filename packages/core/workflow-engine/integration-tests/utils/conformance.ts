import { setTimeout as wait } from "timers/promises"
import { runStoreConformance } from "../../src/__tests__/__fixtures__/conformance"
import { fromPg, PostgresStore } from "../../src/store/postgres"
import { createTestDatabase } from "./database"

const TABLES = [
  "workflow_run",
  "workflow_step",
  "workflow_timer",
  "workflow_schedule",
  "workflow_worker",
  "workflow_outbox",
]

/**
 * The store conformance suite on a fresh database with the engine's schema.
 */
export function runPostgresConformance(preparedStatements: boolean) {
  let database: Awaited<ReturnType<typeof createTestDatabase>>

  runStoreConformance(
    `PostgresStore (pg${preparedStatements ? ", prepared statements" : ""})`,
    async () => {
      database = await createTestDatabase()
      return {
        store: new PostgresStore({
          client: fromPg(database.pool, { preparedStatements }),
        }),
        async reset() {
          // Faster than TRUNCATE on tables this small.
          await database.pool.query(
            TABLES.map((table) => `DELETE FROM ${table}`).join("; ")
          )
        },
        // The store reads the database's clock.
        advance: (ms: number) => wait(ms),
      }
    },
    () => database.drop()
  )
}
