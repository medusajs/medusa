import path from "path"
import { Client, Pool } from "pg"
import { MikroORM } from "@medusajs/framework/mikro-orm/postgresql"
import { TestDatabaseUtils } from "@medusajs/test-utils"
import { databaseUrl, DB } from "./env"
import { JOURNAL_SQL } from "./journal"

async function admin<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ ...DB, database: "postgres" })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

/**
 * The workflows module's own migrations, as an application runs them.
 */
async function migrate(clientUrl: string) {
  const pathToMigrations = path.join(
    path.dirname(require.resolve("@medusajs/workflows/package.json")),
    "dist",
    "migrations"
  )
  const orm = await MikroORM.init({
    ...TestDatabaseUtils.getMikroOrmConfig({
      mikroOrmEntities: [],
      pathToMigrations,
      clientUrl,
    }),
    discovery: { warnWhenNoEntities: false },
  })
  try {
    await orm.getMigrator().up()
  } finally {
    await orm.close()
  }
}

export interface TestDatabase {
  name: string
  /**
   * Direct connections for the controller: inspection, gates, journal reads.
   */
  pool: Pool
  drop(): Promise<void>
}

/**
 * A fresh database with the workflows module's tables and the suite's own.
 */
export async function createTestDatabase(label: string): Promise<TestDatabase> {
  const name = `wf_e2e_${label.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_${
    process.env.JEST_WORKER_ID ?? 1
  }_${Date.now().toString(36)}`
  await admin((client) => client.query(`CREATE DATABASE "${name}"`))
  await migrate(databaseUrl(name))

  const pool = new Pool({ ...DB, database: name, max: 10 })
  pool.on("error", () => undefined)
  await pool.query(JOURNAL_SQL)

  return {
    name,
    pool,
    async drop() {
      await pool.end()
      if (process.env.E2E_KEEP_DATABASES) {
        return
      }
      await admin((client) =>
        client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
      )
    },
  }
}
