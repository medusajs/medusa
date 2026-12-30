import { logger } from "@medusajs/framework/logger"
import { CustomDBMigrator } from "@medusajs/framework/utils"

import {
  defineConfig,
  MikroORM,
  Options,
  SqlEntityManager,
} from "@medusajs/framework/mikro-orm/postgresql"
import {
  createDatabase,
  createPostgresDatabaseTemplate,
  dropDatabase,
  dropPostgresDatabaseTemplate,
  execOrTimeout,
  formatError,
  restorePostgresDatabaseFromTemplate,
} from "./medusa-test-runner-utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

function getDatabaseCredentials() {
  return {
    user: process.env.DB_USERNAME ?? "",
    password: process.env.DB_PASSWORD ?? "",
    host: process.env.DB_HOST ?? "localhost",
    port: parseInt(process.env.DB_PORT ?? "5432"),
  }
}

export function getDatabaseURL(dbName?: string): string {
  const DB_HOST = process.env.DB_HOST ?? "localhost"
  const DB_USERNAME = process.env.DB_USERNAME ?? "postgres"
  const DB_PASSWORD = process.env.DB_PASSWORD ?? ""
  const DB_PORT = process.env.DB_PORT ?? "5432"
  const DB_NAME = dbName ?? process.env.DB_TEMP_NAME

  return `postgres://${encodeURIComponent(DB_USERNAME)}${
    DB_PASSWORD ? `:${encodeURIComponent(DB_PASSWORD)}` : ""
  }@${DB_HOST}:${DB_PORT}/${DB_NAME}`
}

export function getMikroOrmConfig({
  mikroOrmEntities,
  pathToMigrations,
  clientUrl,
  schema,
}: {
  mikroOrmEntities: any[]
  pathToMigrations?: string
  clientUrl?: string
  schema?: string
}): Options {
  const DB_URL = clientUrl ?? getDatabaseURL()

  return defineConfig({
    clientUrl: DB_URL,
    entities: Object.values(mikroOrmEntities),
    schema: schema ?? process.env.MEDUSA_DB_SCHEMA,
    debug: false,
    pool: {
      min: 2,
    },
    migrations: {
      path: pathToMigrations,
      pathTs: pathToMigrations,
      silent: true,
      // Snapshots only matter when generating migrations, and writing them
      // leaves stray `.snapshot-<test db>.json` files in the source tree.
      snapshot: false,
    },
    extensions: [CustomDBMigrator],
  })
}

export interface TestDatabase {
  mikroOrmEntities: any[]
  pathToMigrations?: string | string[]
  schema?: string
  clientUrl?: string

  orm: MikroORM | null
  manager: SqlEntityManager | null

  setupDatabase(): Promise<void>
  clearDatabase(): Promise<void>
  getManager(): SqlEntityManager
  forkManager(): SqlEntityManager
  getOrm(): MikroORM
}

/**
 * Applies the migrations of a single directory. Used when a suite lists several
 * migration sources (e.g. a module plus the provider under test), since a
 * MikroORM instance only ever reads one migrations directory.
 */
async function runMigrationsFromPath(
  pathToMigrations: string,
  clientUrl?: string,
  schema?: string
): Promise<void> {
  const orm = await MikroORM.init({
    ...getMikroOrmConfig({
      mikroOrmEntities: [],
      pathToMigrations,
      clientUrl,
      schema,
    }),
    discovery: { warnWhenNoEntities: false },
  })

  try {
    await orm.getMigrator().up()
  } finally {
    await orm.close()
  }
}

export function getMikroOrmWrapper({
  mikroOrmEntities,
  pathToMigrations,
  clientUrl,
  schema,
}: {
  mikroOrmEntities: any[]
  pathToMigrations?: string | string[]
  clientUrl?: string
  schema?: string
}): TestDatabase {
  return {
    mikroOrmEntities,
    pathToMigrations,
    clientUrl: clientUrl ?? getDatabaseURL(),
    schema: schema ?? process.env.MEDUSA_DB_SCHEMA,

    orm: null,
    manager: null,

    getManager() {
      if (this.manager === null) {
        throw new Error("manager entity not available")
      }

      return this.manager
    },

    forkManager() {
      if (this.manager === null) {
        throw new Error("manager entity not available")
      }

      return this.manager.fork()
    },

    getOrm() {
      if (this.orm === null) {
        throw new Error("orm entity not available")
      }

      return this.orm
    },

    async setupDatabase() {
      const migrationPaths = Array.isArray(this.pathToMigrations)
        ? this.pathToMigrations
        : this.pathToMigrations
          ? [this.pathToMigrations]
          : []

      const OrmConfig = getMikroOrmConfig({
        mikroOrmEntities: this.mikroOrmEntities,
        pathToMigrations: migrationPaths[0],
        clientUrl: this.clientUrl,
        schema: this.schema,
      })

      try {
        this.orm = await MikroORM.init(OrmConfig)
        this.manager = this.orm.em

        try {
          await this.orm.getSchemaGenerator().ensureDatabase()
        } catch (err) {
          logger.error("Error ensuring database:", err)
          throw err
        }

        await this.manager?.execute(
          `CREATE SCHEMA IF NOT EXISTS "${this.schema ?? "public"}";`
        )

        if (migrationPaths.length > 1) {
          // Explicit sources own the schema, so the entity-derived schema is
          // never generated on top of them.
          for (const migrationPath of migrationPaths) {
            await runMigrationsFromPath(
              migrationPath,
              this.clientUrl,
              this.schema
            )
          }

          return
        }

        const pendingMigrations = await this.orm
          .getMigrator()
          .getPendingMigrations()

        if (pendingMigrations && pendingMigrations.length > 0) {
          await this.orm
            .getMigrator()
            .up({ migrations: pendingMigrations.map((m) => m.name!) })
        } else {
          await this.orm.schema.refreshDatabase()
        }
      } catch (error) {
        if (this.orm) {
          try {
            await this.orm.close()
          } catch (closeError) {
            logger.error("Error closing ORM:", closeError)
          }
        }
        this.orm = null
        this.manager = null
        throw error
      }
    },

    async clearDatabase() {
      if (this.orm === null) {
        throw new Error("ORM not configured")
      }

      try {
        await this.manager?.execute(
          `DROP SCHEMA IF EXISTS "${this.schema ?? "public"}" CASCADE;`
        )

        await this.manager?.execute(
          `CREATE SCHEMA IF NOT EXISTS "${this.schema ?? "public"}";`
        )

        const closePromise = this.orm.close()

        await execOrTimeout(closePromise)
      } catch (error) {
        logger.error("Error clearing database:", error)
        try {
          await this.orm?.close()
        } catch (closeError) {
          logger.error("Error during forced ORM close:", closeError)
        }
        throw error
      } finally {
        this.orm = null
        this.manager = null
      }
    },
  }
}

export const dbTestUtilFactory = (): any => ({
  pgConnection_: null,

  create: async function (dbName: string) {
    try {
      await createDatabase(
        { databaseName: dbName, errorIfExist: false },
        getDatabaseCredentials()
      )
    } catch (error) {
      logger.error("Error creating database:", error)
      throw error
    }
  },

  snapshot: async function ({
    databaseName,
    templateName,
  }: {
    databaseName: string
    templateName: string
  }) {
    try {
      await createPostgresDatabaseTemplate({ databaseName, templateName })
      disposePoolConnections(this.pgConnection_)
    } catch (error) {
      logger.error(`Error creating database template:\n${formatError(error)}`)
      throw error
    }
  },

  restore: async function ({
    databaseName,
    templateName,
  }: {
    databaseName: string
    templateName: string
  }) {
    try {
      await restorePostgresDatabaseFromTemplate({ databaseName, templateName })
      disposePoolConnections(this.pgConnection_)
    } catch (error) {
      logger.error(
        `Error restoring database from template:\n${formatError(error)}`
      )
      throw error
    }
  },

  dropTemplate: async function (templateName: string) {
    try {
      await dropPostgresDatabaseTemplate(templateName)
    } catch (error) {
      logger.error(`Error dropping database template:\n${formatError(error)}`)
      throw error
    }
  },

  teardown: async function ({ schema }: { schema?: string } = {}) {
    if (!this.pgConnection_) {
      return
    }

    try {
      const runRawQuery = this.pgConnection_.raw.bind(this.pgConnection_)
      schema ??= "public"

      const { rows: tableNames } = await runRawQuery(`SELECT table_name
                                              FROM information_schema.tables
                                              WHERE table_schema = '${schema}';`)

      const skipIndexPartitionPrefix = "cat_"
      const mainPartitionTables = ["index_data", "index_relation"]
      let hasIndexTables = false

      const tablesToTruncate: string[] = []
      const allTablesToVerify: string[] = []

      for (const { table_name } of tableNames) {
        if (mainPartitionTables.includes(table_name)) {
          hasIndexTables = true
        }

        if (
          table_name.startsWith(skipIndexPartitionPrefix) ||
          mainPartitionTables.includes(table_name)
        ) {
          allTablesToVerify.push(table_name)
          continue
        }

        tablesToTruncate.push(`${schema}."${table_name}"`)
        allTablesToVerify.push(table_name)
      }

      const allTablesToTruncase = [
        ...tablesToTruncate,
        ...(hasIndexTables ? mainPartitionTables : []),
      ].join(", ")

      if (allTablesToTruncase) {
        await runRawQuery(`TRUNCATE ${allTablesToTruncase};`)
      }

      const verifyEmpty = async (maxRetries = 5) => {
        for (let retry = 0; retry < maxRetries; retry++) {
          const countQueries = allTablesToVerify.map(
            (tableName) =>
              `SELECT '${tableName}' as table_name, COUNT(*) as count FROM ${schema}."${tableName}"`
          )

          const { rows: counts } = await runRawQuery(
            countQueries.join(" UNION ALL ")
          )

          const nonEmptyTables = counts.filter(
            (row: { table_name: string; count: string }) =>
              parseInt(row.count) > 0
          )

          if (nonEmptyTables.length === 0) {
            return true
          }

          if (retry < maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, 100))
          } else {
            const tableList = nonEmptyTables
              .map(
                (t: { table_name: string; count: string }) =>
                  `${t.table_name}(${t.count})`
              )
              .join(", ")
            logger.warn(
              `Some tables still contain data after truncate: ${tableList}`
            )
          }
        }
        return false
      }

      await verifyEmpty()
    } catch (error) {
      logger.error("Error during database teardown:", error)
      throw error
    }
  },

  shutdown: async function (dbName: string) {
    try {
      await closePgConnection(this.pgConnection_)
      await unregisterFrameworkPgConnection(this.pgConnection_)

      return await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        getDatabaseCredentials()
      )
    } catch (error) {
      logger.error("Error during database shutdown:", error)
      try {
        await closePgConnection(this.pgConnection_)
        await unregisterFrameworkPgConnection(this.pgConnection_)
      } catch (cleanupError) {
        logger.error("Error during forced cleanup:", cleanupError)
      }
      throw error
    } finally {
      this.pgConnection_ = null
    }
  },
})

/**
 * Snapshots and restores terminate every backend of the database, but knex doesn't
 * mark a connection that was running a query as disposed until its socket closes.
 * Mark them all so the pool replaces them instead of handing them out.
 */
function disposePoolConnections(pgConnection: any) {
  const pool = pgConnection?.client?.pool

  for (const { resource } of [...(pool?.free ?? []), ...(pool?.used ?? [])]) {
    resource.__knex__disposed ??=
      "Connection terminated by the database snapshot or restore"
  }
}

async function closePgConnection(pgConnection: any) {
  if (!pgConnection) {
    return
  }

  const cleanupPromises: Promise<any>[] = []

  if (pgConnection.context?.destroy) {
    cleanupPromises.push(
      execOrTimeout(pgConnection.context.destroy()).catch(() => void 0)
    )
  }

  if (pgConnection.destroy) {
    cleanupPromises.push(
      execOrTimeout(pgConnection.destroy()).catch(() => void 0)
    )
  }

  await Promise.all(cleanupPromises)
}

async function unregisterFrameworkPgConnection(pgConnection: any) {
  if (!pgConnection) {
    return
  }

  const { container } = await import("@medusajs/framework")

  if (!container.hasRegistration(ContainerRegistrationKeys.PG_CONNECTION)) {
    return
  }

  let registeredConnection: unknown
  try {
    registeredConnection = container.resolve(
      ContainerRegistrationKeys.PG_CONNECTION
    )
  } catch {
    // A disposed container no longer resolves anything
    return
  }

  if (registeredConnection !== pgConnection) {
    return
  }

  delete (container as { registrations?: Record<string, unknown> })
    .registrations?.[ContainerRegistrationKeys.PG_CONNECTION]
}
