import { MikroORM } from "@medusajs/framework/mikro-orm/postgresql"
import { ModulesSdkUtils } from "@medusajs/framework/utils"
import {
  createDatabase,
  dropDatabase,
  TestDatabaseUtils,
} from "@medusajs/test-utils"
import {
  fromKnex,
  PostgresStore,
  SqlClient,
} from "@medusajs/workflow-engine/postgres"
import { join } from "path"

jest.setTimeout(60_000)

const MIGRATIONS = join(__dirname, "../../src/migrations")

type Connection = ReturnType<typeof ModulesSdkUtils.createPgConnection>

const dbCredentials = {
  user: process.env.DB_USERNAME ?? "postgres",
  password: process.env.DB_PASSWORD ?? "",
  host: process.env.DB_HOST ?? "localhost",
}

/**
 * A fresh database with only the module's migrations applied, the way a
 * Medusa app gets the engine's tables.
 */
async function migratedDatabase(label: string, preparedStatements: boolean) {
  const name = `medusa-workflows-${label}-${
    process.env.JEST_WORKER_ID ?? 1
  }-${Date.now()}`
  const clientUrl = TestDatabaseUtils.getDatabaseURL(name)
  await createDatabase({ databaseName: name }, dbCredentials)

  const orm = await MikroORM.init({
    ...TestDatabaseUtils.getMikroOrmConfig({
      mikroOrmEntities: [],
      pathToMigrations: MIGRATIONS,
      clientUrl,
    }),
    discovery: { warnWhenNoEntities: false },
  })
  try {
    await orm.getMigrator().up()
  } finally {
    await orm.close()
  }

  return connect(name, clientUrl, preparedStatements)
}

function connect(name: string, clientUrl: string, preparedStatements: boolean) {
  const connection: Connection = ModulesSdkUtils.createPgConnection({
    clientUrl,
    schema: "public",
  })
  return {
    connection,
    client: fromKnex(connection, { preparedStatements }) as SqlClient,
    async drop() {
      await connection.destroy()
      await dropDatabase({ databaseName: name }, dbCredentials)
    },
  }
}

// The engine's own suite holds PostgresStore to the store contract on this
// schema over pg; this checks the knex client a Medusa app uses.
describe.each([false, true])(
  "PostgresStore over knex (prepared statements: %s)",
  (preparedStatements) => {
    let db: Awaited<ReturnType<typeof migratedDatabase>>
    let store: PostgresStore

    beforeAll(async () => {
      db = await migratedDatabase(
        preparedStatements ? "knex-prepared" : "knex",
        preparedStatements
      )
      store = new PostgresStore({ client: db.client })
    })

    afterAll(async () => {
      await db?.drop()
    })

    it("creates, commits, fences and lists a run", async () => {
      const id = `run_${preparedStatements}`
      const created = await store.createRun(
        {
          id,
          workflowId: "knex",
          transactionId: id,
          status: "running",
          durability: "full",
          definitionHash: "hash",
          input: { at: new Date("2026-01-01T00:00:00.000Z") },
          context: {},
          metadata: {},
          errors: [],
          flags: {},
          idempotent: false,
          retentionMs: 60_000,
        },
        { unique: true, idempotent: false },
        { owner: "knex", ttlMs: 30_000 }
      )
      if (created.kind !== "created") {
        throw new Error(`Expected a new run, got ${created.kind}`)
      }

      await store.commit(created.lease!, {
        steps: [{ stepId: "a", status: "succeeded", attempt: 1, output: 1 }],
      })
      await store.commit(created.lease!, {
        status: "succeeded",
        result: { ok: true },
        finished: true,
        releaseLease: true,
      })
      await expect(
        store.commit(created.lease!, { status: "failed" })
      ).rejects.toThrow()

      const loaded = await store.loadRun(id, { steps: true })
      expect(loaded).toEqual(
        expect.objectContaining({
          status: "succeeded",
          input: { at: new Date("2026-01-01T00:00:00.000Z") },
          result: { ok: true },
        })
      )
      expect(loaded!.steps).toEqual([
        expect.objectContaining({ stepId: "a", output: 1 }),
      ])
      const [runs, count] = await store.queryRuns({ workflowId: "knex" })
      expect(count).toEqual(1)
      expect(runs.map((run) => run.id)).toEqual([id])
    })
  }
)
