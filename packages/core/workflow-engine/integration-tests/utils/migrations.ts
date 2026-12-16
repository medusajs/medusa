import { readdirSync } from "fs"
import { join } from "path"
import type { Pool } from "pg"
import type { Migration } from "./migration-stub"

const MIGRATIONS_DIR = join(
  __dirname,
  "../../../../modules/workflows/src/migrations"
)

/**
 * Applies the workflows module's migrations, the way a Medusa app gets the
 * engine's tables.
 */
export async function applySchema(pool: Pool) {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^Migration.*\.ts$/.test(file))
    .sort()

  for (const file of files) {
    const MigrationClass = Object.values(
      require(join(MIGRATIONS_DIR, file))
    ).find(
      (value) => typeof value === "function" && "up" in value.prototype
    ) as new () => Migration & { up(): Promise<void> }
    const migration = new MigrationClass()
    await migration.up()

    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      for (const sql of migration.getQueries()) {
        await client.query(sql)
      }
      await client.query("COMMIT")
    } catch (error) {
      await client.query("ROLLBACK")
      throw new Error(`${file}: ${(error as Error).message}`)
    } finally {
      client.release()
    }
  }
}
