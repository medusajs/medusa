import { asValue } from "@medusajs/framework/awilix"
import { logger } from "@medusajs/framework/logger"
import { Migrator } from "@medusajs/framework/migrations"
import { MedusaAppOutput } from "@medusajs/framework/modules-sdk"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  getResolvedPlugins,
  mergePluginModules,
  Modules,
} from "@medusajs/framework/utils"
import { dbTestUtilFactory, getDatabaseURL } from "./database"
import {
  applyEnvVarsToProcess,
  clearInstances,
  closeWaitingroomClient,
  configLoaderOverride,
  formatError,
  initDb,
  migrateDatabase,
  migrateSearchIndexes,
  startApp,
  syncLinks,
} from "./medusa-test-runner-utils"
import { waitWorkflowExecutions } from "./medusa-test-runner-utils/wait-workflow-executions"
import { ulid } from "ulid"

export interface MedusaSuiteOptions {
  dbConnection: any // knex instance
  getContainer: () => MedusaContainer
  api: any
  dbUtils: {
    create: (dbName: string) => Promise<void>
    snapshot: (options?: { templateName?: string }) => Promise<void>
    restore: (options?: { templateName?: string }) => Promise<void>
    teardown: (options: { schema?: string }) => Promise<void>
    shutdown: (dbName: string) => Promise<void>
  }
  dbConfig: {
    dbName: string
    schema: string
    clientUrl: string
  }
  getMedusaApp: () => MedusaAppOutput
  utils: {
    waitWorkflowExecutions: () => Promise<void>
  }
}

interface TestRunnerConfig {
  moduleName?: string
  env?: Record<string, any>
  dbName?: string
  medusaConfigFile?: string
  schema?: string
  debug?: boolean
  hooks?: {
    beforeServerStart?: (container: MedusaContainer) => Promise<void>
  }
  cwd?: string
}

type TestApplicationPaths = { cwd: string; medusaConfigFile: string }
type PrepareTestApplication = (
  paths: TestApplicationPaths
) => TestApplicationPaths

let prepareApplication: PrepareTestApplication | undefined

/**
 * Select an application synchronously before testSuite registers workflow hooks.
 * The suite environment is applied during selection. Pass undefined to reset.
 */
export function setTestApplicationPreparer(prepare?: PrepareTestApplication) {
  prepareApplication = prepare
}

class MedusaTestRunner {
  private dbName: string
  private dbTemplateName: string
  private schema: string
  private modulesConfigPath: string
  private cwd: string
  private env: Record<string, any>
  private debug: boolean

  private dbUtils: ReturnType<typeof dbTestUtilFactory>
  private dbConfig: {
    dbName: string
    clientUrl: string
    schema: string
    debug: boolean
  }

  private globalContainer: MedusaContainer | null = null
  private apiUtils: any = null
  private loadedApplication: any = null
  private shutdown: () => Promise<void> = async () => void 0
  private hooks: TestRunnerConfig["hooks"] = {}
  private databaseTemplateReady = false
  private skipNextRestore = false
  private restoreEnvVars: () => void = () => void 0

  constructor(config: TestRunnerConfig) {
    const tempName = parseInt(process.env.JEST_WORKER_ID || "1")
    const moduleName = config.moduleName ?? ulid()
    this.dbName =
      config.dbName ??
      `medusa-${moduleName.toLowerCase()}-integration-${tempName}`
    this.dbTemplateName = `${this.dbName}-template`
    this.schema = config.schema ?? "public"
    this.cwd = config.cwd ?? config.medusaConfigFile ?? process.cwd()
    this.modulesConfigPath = config.medusaConfigFile ?? this.cwd
    this.env = config.env ?? {}
    if (prepareApplication) {
      const restore = applyEnvVarsToProcess(this.env)
      try {
        const app = prepareApplication({
          cwd: this.cwd,
          medusaConfigFile: this.modulesConfigPath,
        })
        this.cwd = app.cwd
        this.modulesConfigPath = app.medusaConfigFile
      } finally {
        restore()
      }
    }
    this.debug = config.debug ?? false

    this.dbUtils = dbTestUtilFactory()
    this.dbConfig = {
      dbName: this.dbName,
      clientUrl: getDatabaseURL(this.dbName),
      schema: this.schema,
      debug: this.debug,
    }
    this.hooks = config.hooks ?? {}

    this.setupProcessHandlers()
  }

  private setupProcessHandlers(): void {
    process.on("SIGTERM", async () => {
      await this.cleanup()
      process.exit(0)
    })

    process.on("SIGINT", async () => {
      await this.cleanup()
      process.exit(0)
    })
  }

  private createApiProxy(): any {
    return new Proxy(
      {},
      {
        get: (target, prop) => {
          return this.apiUtils?.[prop]
        },
      }
    )
  }

  private createDbConnectionProxy(): any {
    return new Proxy(
      {},
      {
        get: (target, prop) => {
          return this.dbUtils.pgConnection_?.[prop]
        },
      }
    )
  }

  private async initializeDatabase(): Promise<void> {
    try {
      logger.info(`Creating database ${this.dbName}`)
      await this.dbUtils.create(this.dbName)
      this.dbUtils.pgConnection_ = await initDb()

      if (this.schema !== "public") {
        await this.dbUtils.pgConnection_.raw(
          `CREATE SCHEMA IF NOT EXISTS "${this.schema}"`
        )
      }
    } catch (error) {
      logger.error(`Error initializing database:\n${formatError(error)}`)
      await this.cleanup()
      throw error
    }
  }

  private async setupApplication(): Promise<void> {
    const { container, MedusaAppLoader } = await import("@medusajs/framework")
    const appLoader = new MedusaAppLoader({
      medusaConfigPath: this.modulesConfigPath,
      cwd: this.cwd,
    })

    // Load plugins modules
    const configModule = container.resolve(
      ContainerRegistrationKeys.CONFIG_MODULE
    )
    const plugins = await getResolvedPlugins(this.cwd, configModule)
    mergePluginModules(configModule, plugins, this.cwd)

    container.register({
      [ContainerRegistrationKeys.LOGGER]: asValue(logger),
    })

    if (this.hooks?.beforeServerStart) {
      await this.hooks.beforeServerStart(container)
    }

    await this.initializeDatabase()

    const migrator = new Migrator({ container })
    await migrator.ensureMigrationsTable()

    logger.info(
      `Migrating database with core migrations, links, and search indexes ${this.dbName}`
    )
    await migrateDatabase(appLoader)
    await syncLinks(appLoader, this.modulesConfigPath, container, logger)
    await clearInstances()

    // The app is booted here as well as by `startApp` below, and the two share a
    // container, so the Search Module built here is the one the test ends up with.
    // The definitions have to be registered before that, the same way the http
    // loader does it. `clearInstances` empties the registry, hence the placement.
    const { loadSearchIndexes } = require("@medusajs/medusa/loaders/search")
    await loadSearchIndexes({
      plugins: await getResolvedPlugins(this.cwd, configModule, true),
      configModule,
      logger,
    })

    this.loadedApplication = await appLoader.load()

    // Same role as `db:migrate:search` / link sync: create physical indexes
    // before the HTTP app starts (and before suites seed data that is ingested).
    await migrateSearchIndexes(container, logger)

    try {
      const {
        shutdown,
        container: appContainer,
        port,
      } = await startApp({
        cwd: this.modulesConfigPath,
        env: this.env,
      })

      this.globalContainer = appContainer
      this.shutdown = async () => {
        await shutdown()
        if (this.apiUtils?.cancelToken?.source) {
          this.apiUtils.cancelToken.source.cancel(
            "Request canceled by shutdown"
          )
        }
      }

      const { default: axios } = (await import("axios")) as any
      const cancelTokenSource = axios.CancelToken.source()

      this.apiUtils = axios.create({
        baseURL: `http://localhost:${port}`,
        cancelToken: cancelTokenSource.token,
      })

      this.apiUtils.cancelToken = { source: cancelTokenSource }

      await waitWorkflowExecutions(this.globalContainer as MedusaContainer)
    } catch (error) {
      logger.error(`Error starting the app:\n${formatError(error)}`)
      await this.cleanup()
      throw error
    }
  }

  public async cleanup(): Promise<void> {
    try {
      process.removeAllListeners("SIGTERM")
      process.removeAllListeners("SIGINT")

      await this.shutdown()
      await clearInstances()

      if (this.apiUtils?.cancelToken?.source) {
        this.apiUtils.cancelToken.source.cancel("Cleanup")
      }

      if (this.globalContainer?.dispose) {
        await this.globalContainer.dispose()
      }

      if (this.databaseTemplateReady) {
        await this.dbUtils.dropTemplate(this.dbTemplateName)
      }

      await this.dbUtils.shutdown(this.dbName)
      await closeWaitingroomClient()

      this.databaseTemplateReady = false
      this.skipNextRestore = false
      this.apiUtils = null
      this.loadedApplication = null
      this.globalContainer = null

      if (global.gc) {
        global.gc()
      }
    } catch (error) {
      logger.error(`Error during cleanup:\n${formatError(error)}`)
    } finally {
      this.restoreEnvVars()
      this.restoreEnvVars = () => void 0
    }
  }

  public async beforeAll(): Promise<void> {
    try {
      this.setupProcessHandlers()
      this.restoreEnvVars = applyEnvVarsToProcess(this.env)
      await configLoaderOverride(this.cwd, this.dbConfig)
      await this.setupApplication()
    } catch (error) {
      await this.cleanup()
      throw error
    }
  }

  private async snapshotDatabase(): Promise<void> {
    await this.dbUtils.snapshot({
      databaseName: this.dbName,
      templateName: this.dbTemplateName,
    })
    this.databaseTemplateReady = true
  }

  public async beforeEach(): Promise<void> {
    try {
      if (!this.databaseTemplateReady) {
        // Snapshot after the suite's own beforeAll hooks so custom schema changes
        // (for example ad-hoc link tables) are included in the restore template.
        await this.snapshotDatabase()
        return
      }

      if (this.skipNextRestore) {
        this.skipNextRestore = false
        return
      }

      await this.dbUtils.restore({
        databaseName: this.dbName,
        templateName: this.dbTemplateName,
      })
      await this.markWorkflowWorkersAlive()
    } catch (error) {
      logger.error(`Error restoring database:\n${formatError(error)}`)
      throw error
    }
  }

  /**
   * The restored database holds the workflow engine's heartbeats from when it
   * was snapshotted, so the engine would take the running app for a dead
   * instance and run its waiting steps again.
   */
  private async markWorkflowWorkersAlive(): Promise<void> {
    const workflowEngine = this.globalContainer?.resolve(
      Modules.WORKFLOW_ENGINE,
      { allowUnregistered: true }
    )
    await workflowEngine?.refreshWorkerHeartbeats?.()
  }

  public async afterEach(): Promise<void> {
    if (!this.globalContainer) {
      return
    }

    try {
      await waitWorkflowExecutions(this.globalContainer)
    } catch (error) {
      logger.error(
        `Error waiting for workflow executions to finish:\n${formatError(
          error
        )}`
      )
      throw error
    }
  }

  public getOptions(): MedusaSuiteOptions {
    return {
      api: this.createApiProxy(),
      dbConnection: this.createDbConnectionProxy(),
      getMedusaApp: () => this.loadedApplication,
      getContainer: () => this.globalContainer as MedusaContainer,
      dbConfig: {
        dbName: this.dbName,
        schema: this.schema,
        clientUrl: this.dbConfig.clientUrl,
      },
      dbUtils: {
        ...this.dbUtils,
        snapshot: async (options) => {
          await this.dbUtils.snapshot({
            databaseName: this.dbName,
            templateName: options?.templateName ?? this.dbTemplateName,
          })
          this.databaseTemplateReady = true
          this.skipNextRestore = true
        },
        restore: (options) =>
          this.dbUtils.restore({
            databaseName: this.dbName,
            templateName: options?.templateName ?? this.dbTemplateName,
          }),
      },
      utils: {
        waitWorkflowExecutions: () =>
          waitWorkflowExecutions(this.globalContainer as MedusaContainer),
      },
    }
  }
}

export function medusaIntegrationTestRunner({
  moduleName,
  dbName,
  medusaConfigFile,
  schema = "public",
  env = {},
  debug = false,
  testSuite,
  hooks,
  cwd,
}: {
  moduleName?: string
  env?: Record<string, any>
  dbName?: string
  medusaConfigFile?: string
  schema?: string
  debug?: boolean
  testSuite: (options: MedusaSuiteOptions) => void
  hooks?: TestRunnerConfig["hooks"]
  cwd?: string
}) {
  const runner = new MedusaTestRunner({
    moduleName,
    dbName,
    medusaConfigFile,
    schema,
    env,
    debug,
    hooks,
    cwd,
  })

  return describe("", () => {
    let testOptions: MedusaSuiteOptions

    beforeAll(async () => {
      await runner.beforeAll()
      testOptions = runner.getOptions()
    })

    beforeEach(async () => {
      await runner.beforeEach()
    })

    afterEach(async () => {
      await runner.afterEach()
    })

    afterAll(async () => {
      // Run main cleanup
      await runner.cleanup()

      // Clean references to the test options
      for (const key in testOptions) {
        if (typeof testOptions[key] === "function") {
          testOptions[key] = null
        } else if (
          typeof testOptions[key] === "object" &&
          testOptions[key] !== null
        ) {
          Object.keys(testOptions[key]).forEach((k) => {
            testOptions[key][k] = null
          })
          testOptions[key] = null
        }
      }

      // Encourage garbage collection
      // @ts-ignore
      testOptions = null

      if (global.gc) {
        global.gc()
      }
    })

    // Run test suite with options
    testSuite(runner.getOptions())
  })
}
