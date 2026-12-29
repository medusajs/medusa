import { logger } from "@medusajs/framework/logger"
import {
  ContainerRegistrationKeys,
  DmlEntity,
  isSharedConnectionSymbol,
  loadModels,
  Modules,
  ModulesSdkUtils,
  normalizeImportPathWithSource,
  toMikroOrmEntities,
} from "@medusajs/framework/utils"
import * as fs from "fs"
import { getDatabaseURL, getMikroOrmWrapper, TestDatabase } from "./database"
import { formatError } from "./medusa-test-runner-utils"
import { initModules, InitModulesOptions } from "./init-modules"
import { default as MockEventBusService } from "./mock-event-bus-service"
import { ulid } from "ulid"

export interface SuiteOptions<TService = unknown> {
  MikroOrmWrapper: TestDatabase
  medusaApp: any
  service: TService
  dbConfig: {
    schema: string
    clientUrl: string
  }
}

interface ModuleTestRunnerConfig<TService = any> {
  moduleName: string
  moduleModels?: any[]
  moduleOptions?: Record<string, any>
  moduleDependencies?: string[]
  schema?: string
  dbName?: string
  injectedDependencies?: Record<string, any>
  resolve?: string
  debug?: boolean
  cwd?: string
  /**
   * Migration directories to apply instead of deriving the schema from the
   * module models. Needed when the schema under test spans more than one
   * package, e.g. a module and the provider being tested.
   */
  pathToMigrations?: string | string[]
  hooks?: {
    beforeModuleInit?: () => Promise<void>
    afterModuleInit?: (medusaApp: any, service: TService) => Promise<void>
  }
}

function createMikroOrmWrapper(options: {
  moduleModels?: (Function | DmlEntity<any, any>)[]
  resolve?: string
  dbConfig: any
  cwd?: string
  pathToMigrations?: string | string[]
}): {
  MikroOrmWrapper: TestDatabase
  models: (Function | DmlEntity<any, any>)[]
} {
  let moduleModels: (Function | DmlEntity<any, any>)[] =
    options.moduleModels ?? []

  if (!options.moduleModels) {
    const basePath = normalizeImportPathWithSource(
      options.resolve ?? options.cwd ?? process.cwd()
    )

    const modelsPath = fs.existsSync(`${basePath}/dist/models`)
      ? "/dist/models"
      : fs.existsSync(`${basePath}/models`)
        ? "/models"
        : ""

    if (modelsPath) {
      moduleModels = loadModels(`${basePath}${modelsPath}`)
    } else {
      moduleModels = []
    }
  }

  moduleModels = toMikroOrmEntities(moduleModels)

  const MikroOrmWrapper = getMikroOrmWrapper({
    mikroOrmEntities: moduleModels,
    pathToMigrations: options.pathToMigrations,
    clientUrl: options.dbConfig.clientUrl,
    schema: options.dbConfig.schema,
  })

  return { MikroOrmWrapper, models: moduleModels }
}

class ModuleTestRunner<TService = any> {
  private moduleName: string
  private schema: string
  private dbName: string
  private dbConfig: {
    clientUrl: string
    schema: string
    debug: boolean
  }
  private debug: boolean
  private resolve?: string
  private cwd?: string
  private moduleOptions: Record<string, any>
  private moduleDependencies?: string[]
  private injectedDependencies: Record<string, any>
  private pathToMigrations?: string | string[]
  private hooks: ModuleTestRunnerConfig<TService>["hooks"] = {}

  private connection: any = null
  private MikroOrmWrapper!: TestDatabase
  private moduleModels: (Function | DmlEntity<any, any>)[] = []
  private modulesConfig: any = {}
  private moduleOptionsConfig!: InitModulesOptions

  private shutdown: () => Promise<void> = async () => void 0
  private moduleService: any = null
  private medusaApp: any = {}

  constructor(config: ModuleTestRunnerConfig<TService>) {
    const tempName = parseInt(process.env.JEST_WORKER_ID || "1")
    this.moduleName = config.moduleName
    const moduleName = this.moduleName ?? ulid()
    this.dbName =
      config.dbName ??
      `medusa-${moduleName.toLowerCase()}-integration-${tempName}`
    this.schema = config.schema ?? "public"
    this.debug = config.debug ?? false
    this.resolve = config.resolve
    this.cwd = config.cwd
    this.moduleOptions = config.moduleOptions ?? {}
    this.moduleDependencies = config.moduleDependencies
    this.injectedDependencies = config.injectedDependencies ?? {}
    this.pathToMigrations = config.pathToMigrations
    this.hooks = config.hooks ?? {}

    this.dbConfig = {
      clientUrl: getDatabaseURL(this.dbName),
      schema: this.schema,
      debug: this.debug,
    }

    this.setupProcessHandlers()
    this.initializeConfig(config.moduleModels)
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

  private initializeConfig(moduleModels?: any[]): void {
    const moduleSdkImports = require("@medusajs/framework/modules-sdk")

    // Use a unique connection for all the entire suite
    this.connection = ModulesSdkUtils.createPgConnection(this.dbConfig)

    const { MikroOrmWrapper, models } = createMikroOrmWrapper({
      moduleModels,
      resolve: this.resolve,
      dbConfig: this.dbConfig,
      cwd: this.cwd,
      pathToMigrations: this.pathToMigrations,
    })

    this.MikroOrmWrapper = MikroOrmWrapper
    this.moduleModels = models

    this.modulesConfig = {
      [this.moduleName]: {
        definition: moduleSdkImports.ModulesDefinition[this.moduleName],
        resolve: this.resolve,
        dependencies: this.moduleDependencies,
        options: {
          database: this.dbConfig,
          ...this.moduleOptions,
          // As in the app: a module given its own database opens its own
          // connection.
          [isSharedConnectionSymbol]: !this.moduleOptions.database,
        },
      },
    }

    this.moduleOptionsConfig = {
      injectedDependencies: {
        [ContainerRegistrationKeys.PG_CONNECTION]: this.connection,
        [Modules.EVENT_BUS]: new MockEventBusService(),
        [ContainerRegistrationKeys.LOGGER]: console,
        [ContainerRegistrationKeys.CONFIG_MODULE]: {
          modules: this.modulesConfig,
        },
        ...this.injectedDependencies,
      },
      modulesConfig: this.modulesConfig,
      databaseConfig: this.dbConfig,
      preventConnectionDestroyWarning: true,
      cwd: this.cwd,
    }
  }

  private createMedusaAppProxy(): any {
    return new Proxy(
      {},
      {
        get: (target, prop) => {
          return this.medusaApp?.[prop]
        },
      }
    )
  }

  private createServiceProxy(): any {
    const boundMethods = new WeakMap<
      object,
      Map<PropertyKey, { method: Function; bound: Function }>
    >()
    return new Proxy(
      {},
      {
        get: (target, prop) => {
          const service = this.moduleService
          const value = service?.[prop]
          // Methods are bound so that services using private class members
          // work through the proxy. Jest mocks are returned as they are, so
          // assertions on them still work.
          if (typeof value !== "function" || "mock" in value) {
            return value
          }
          let methods = boundMethods.get(service)
          if (!methods) {
            methods = new Map()
            boundMethods.set(service, methods)
          }
          let entry = methods.get(prop)
          if (entry?.method !== value) {
            entry = { method: value, bound: value.bind(service) }
            methods.set(prop, entry)
          }
          return entry!.bound
        },
      }
    )
  }

  public async beforeAll(): Promise<void> {
    try {
      this.setupProcessHandlers()
      process.env.LOG_LEVEL = "error"
    } catch (error) {
      await this.cleanup()
      throw error
    }
  }

  public async beforeEach(): Promise<void> {
    try {
      if (this.moduleModels.length) {
        await this.MikroOrmWrapper.setupDatabase()
      }

      if (this.hooks?.beforeModuleInit) {
        await this.hooks.beforeModuleInit()
      }

      const output = await initModules(this.moduleOptionsConfig)
      this.shutdown = output.shutdown
      this.medusaApp = output.medusaApp
      this.moduleService = output.medusaApp.modules[this.moduleName]

      if (this.hooks?.afterModuleInit) {
        await this.hooks.afterModuleInit(this.medusaApp, this.moduleService)
      }
    } catch (error) {
      // Deliberately not cleaning up: the shared connection lives for the whole
      // suite, so destroying it here would replace every later failure with an
      // unrelated "Unable to acquire a connection". `afterAll` still cleans up.
      logger.error(`Error in beforeEach:\n${formatError(error)}`)
      throw error
    }
  }

  public async afterEach(): Promise<void> {
    try {
      if (this.moduleModels.length) {
        await this.MikroOrmWrapper.clearDatabase()
      }
      await this.shutdown()
      this.moduleService = {}
      this.medusaApp = {}
    } catch (error) {
      logger.error(`Error in afterEach:\n${formatError(error)}`)
      throw error
    }
  }

  public async cleanup(): Promise<void> {
    try {
      process.removeAllListeners("SIGTERM")
      process.removeAllListeners("SIGINT")

      await (this.connection as any)?.context?.destroy()
      await (this.connection as any)?.destroy()

      this.moduleService = null
      this.medusaApp = null
      this.connection = null

      if (global.gc) {
        global.gc()
      }
    } catch (error) {
      logger.error(`Error during cleanup:\n${formatError(error)}`)
    }
  }

  public getOptions(): SuiteOptions<TService> {
    return {
      MikroOrmWrapper: this.MikroOrmWrapper,
      medusaApp: this.createMedusaAppProxy(),
      service: this.createServiceProxy(),
      dbConfig: {
        schema: this.schema,
        clientUrl: this.dbConfig.clientUrl,
      },
    }
  }
}

export function moduleIntegrationTestRunner<TService = any>({
  moduleName,
  moduleModels,
  moduleOptions = {},
  moduleDependencies,
  schema = "public",
  dbName,
  debug = false,
  testSuite,
  resolve,
  injectedDependencies = {},
  cwd,
  hooks,
  pathToMigrations,
}: {
  moduleName: string
  moduleModels?: any[]
  moduleOptions?: Record<string, any>
  moduleDependencies?: string[]
  schema?: string
  dbName?: string
  injectedDependencies?: Record<string, any>
  resolve?: string
  debug?: boolean
  cwd?: string
  hooks?: ModuleTestRunnerConfig<TService>["hooks"]
  pathToMigrations?: string | string[]
  testSuite: (options: SuiteOptions<TService>) => void
}) {
  const runner = new ModuleTestRunner<TService>({
    moduleName,
    moduleModels,
    moduleOptions,
    moduleDependencies,
    schema,
    dbName,
    debug,
    resolve,
    injectedDependencies,
    cwd,
    hooks,
    pathToMigrations,
  })

  return describe("", () => {
    let testOptions: SuiteOptions<TService>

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
