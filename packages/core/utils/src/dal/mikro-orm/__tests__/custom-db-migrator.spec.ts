import { join } from "path"
import { Utils } from "@medusajs/deps/mikro-orm/core"
import { MigrationRunner } from "@medusajs/deps/mikro-orm/migrations"
import { CustomDBMigrator } from "../custom-db-migrator"

const migrationPath = join(
  __dirname,
  "..",
  "__fixtures__",
  "custom-db-migrator",
  "Migration20260101000000.ts"
)

function createMigrator(schema?: string) {
  const transaction = { name: "migration-transaction" }
  const driver = {
    execute: jest.fn(async () => []),
    getConnection: () => ({
      transactional: async (cb: (trx: unknown) => Promise<void>) =>
        await cb(transaction),
    }),
    getPlatform: () => ({
      getSchemaHelper: () => ({
        getSchemaBeginning: () => "",
        getSchemaEnd: () => "",
      }),
    }),
  }
  const config = { options: { schema }, get: () => undefined }

  const migrator = Object.create(CustomDBMigrator.prototype)
  Object.assign(migrator, {
    driver,
    config,
    runner: new MigrationRunner(
      driver as any,
      { transactional: true } as any,
      config as any
    ),
    storage: { getMigrationName: (name: string) => name },
  })

  return { migrator, driver, transaction }
}

describe("CustomDBMigrator", () => {
  beforeEach(() => {
    jest
      .spyOn(Utils, "dynamicImport")
      .mockImplementation(async (path: string) => require(path))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each(["up", "down"])(
    "should set the search_path inside the migration transaction on %s",
    async (method) => {
      const { migrator, driver, transaction } = createMigrator("my_schema")

      const handler = migrator.resolve({
        path: migrationPath,
        name: "Migration20260101000000",
      })
      await handler[method]()

      const calls = driver.execute.mock.calls as unknown[][]
      expect(calls[0][0]).toEqual("SET LOCAL search_path TO my_schema")
      expect(calls.map((call) => call[3])).toEqual(calls.map(() => transaction))
    }
  )

  it("should run the migration class when the file exports something before it", async () => {
    jest
      .spyOn(Utils, "dynamicImport")
      .mockImplementation(async (path: string) => ({
        TABLE: "post",
        ...require(path),
      }))
    const { migrator, driver } = createMigrator()

    const handler = migrator.resolve({
      path: migrationPath,
      name: "Migration20260101000000",
    })
    await handler.up()

    expect(driver.execute).toHaveBeenCalledTimes(1)
  })

  it("should not set the search_path when no schema is configured", async () => {
    const { migrator, driver } = createMigrator()

    const handler = migrator.resolve({
      path: migrationPath,
      name: "Migration20260101000000",
    })
    await handler.up()

    const statements = (driver.execute.mock.calls as unknown[][]).map(
      (call) => call[0]
    )
    expect(statements).toEqual([`create table "post" ("id" text not null);`])
  })
})
