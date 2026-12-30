import fs from "fs"
import path from "path"
import { Pool } from "pg"
import { ARTIFACTS_DIR } from "./env"

const TABLES = [
  "workflow_run",
  "workflow_step",
  "workflow_timer",
  "workflow_schedule",
  "workflow_worker",
  "workflow_outbox",
  "e2e_journal",
  "e2e_event",
  "e2e_gate",
]

/**
 * Writes the engine's tables, the journal and the node logs of a failed test
 * to `ARTIFACTS_DIR/<database>/<test>/`. Returns the directory.
 */
export async function dumpArtifacts(options: {
  pool: Pool
  database: string
  test: string
  logsDir: string
  extra?: Record<string, unknown>
}): Promise<string> {
  const slug = options.test.replace(/[^a-z0-9]+/gi, "-").slice(0, 120)
  const dir = path.join(ARTIFACTS_DIR, options.database, slug)
  fs.mkdirSync(dir, { recursive: true })

  for (const table of TABLES) {
    try {
      const { rows } = await options.pool.query(`SELECT * FROM ${table}`)
      fs.writeFileSync(
        path.join(dir, `${table}.json`),
        JSON.stringify(rows, null, 2)
      )
    } catch (error) {
      fs.writeFileSync(
        path.join(dir, `${table}.error.txt`),
        String((error as Error)?.message ?? error)
      )
    }
  }
  if (options.extra) {
    fs.writeFileSync(
      path.join(dir, "extra.json"),
      JSON.stringify(options.extra, null, 2)
    )
  }
  if (fs.existsSync(options.logsDir)) {
    for (const file of fs.readdirSync(options.logsDir)) {
      fs.copyFileSync(path.join(options.logsDir, file), path.join(dir, file))
    }
  }
  return dir
}
