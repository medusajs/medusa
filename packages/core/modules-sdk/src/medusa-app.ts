import { asValue } from "@medusajs/deps/awilix"
import {
  ConfigModule,
  ExternalModuleDeclaration,
  FlagSettings,
  IIndexService,
  ISearchModuleService,
  ILinkMigrationsPlanner,
  InternalModuleDeclaration,
  LoadedModule,
  Logger,
  MedusaContainer,
  ModuleBootstrapDeclaration,
  ModuleDefinition,
  ModuleExports,
  ModuleServiceInitializeOptions,
  RemoteQueryFunction,
  SearchTypes,
} from "@medusajs/types"
import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  discoverFeatureFlagsFromDir,
  dynamicImport,
  executeWithConcurrency,
  FeatureFlag,
  getBuildManifest,
  GraphQLUtils,
  isObject,
  isSharedConnectionSymbol,
  isString,
  MedusaError,
  MODULE_PACKAGE_NAMES,
  Modules,
  ModulesSdkUtils,
  promiseAll,
  registerFeatureFlag,
  withDbTroubleshootingLink,
  DBTroubleshootingSection,
} from "@medusajs/utils"
import { createHash } from "crypto"
import { Link } from "./link"
import {
  MedusaModule,
  MigrationOptions,
  ModuleBootstrapOptions,
  RegisterModuleJoinerConfig,
} from "./medusa-module"
import { createQuery } from "./remote-query"
import { MODULE_SCOPE } from "./types"

const LinkModulePackage = MODULE_PACKAGE_NAMES[Modules.LINK]

const SSL_NOT_SUPPORTED_REGEX = /server does not support SSL/i

function getMigrationConnectionTimeout(): number {
  return process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT
    ? parseInt(process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT)
    : 10000
}

/**
 * Verify that a database connection can be established before running
 * migrations. Without this check, a stalled connection (for example, a wrong
 * database URL or an SSL handshake that never completes) hangs the migrator
 * indefinitely with no error. This fails fast with an actionable message
 * instead.
 *
 * The pool retries failed connections and only reports them through its
 * `createFail` event, so the underlying error is read from there.
 */
export async function verifyMigrationConnection(
  knex: ReturnType<typeof ModulesSdkUtils.createPgConnection>
): Promise<void> {
  const connectionTimeout = getMigrationConnectionTimeout()
  const pool = knex.client?.pool
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined
  let lastConnectionError: Error | undefined
  let onCreateFail: ((eventId: unknown, error: Error) => void) | undefined

  const sslNotSupported = new Promise<never>((_, reject) => {
    onCreateFail = (_eventId, error) => {
      lastConnectionError = error
      if (SSL_NOT_SUPPORTED_REGEX.test(error?.message)) {
        reject(error)
      }
    }
    pool?.on?.("createFail", onCreateFail)
  })

  const timeout = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(
        new MedusaError(
          MedusaError.Types.DB_ERROR,
          withDbTroubleshootingLink(
            `Could not connect to the database while running migrations. The connection timed out after ${
              connectionTimeout / 1000
            } seconds, which usually indicates an incorrect database URL or an SSL configuration issue.${
              lastConnectionError
                ? ` Last connection error: ${lastConnectionError.message}`
                : ""
            }`,
            DBTroubleshootingSection.MIGRATIONS
          )
        )
      )
    }, connectionTimeout)
  })

  try {
    await Promise.race([knex.raw("SELECT 1"), timeout, sslNotSupported])
  } catch (error) {
    if (error instanceof MedusaError) {
      throw error
    }

    const hint = SSL_NOT_SUPPORTED_REGEX.test(error?.message)
      ? `Medusa uses SSL by default when the database host isn't localhost. To disable SSL, add "sslmode=disable" to the database URL's query parameters, or set "projectConfig.databaseDriverOptions.connection.ssl" to false in medusa-config.ts.`
      : "This usually indicates an incorrect database URL or an SSL configuration issue."

    throw new MedusaError(
      MedusaError.Types.DB_ERROR,
      withDbTroubleshootingLink(
        `Could not connect to the database while running migrations: ${
          error?.message ?? error
        }. ${hint}`,
        DBTroubleshootingSection.MIGRATIONS
      )
    )
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle)
    }
    pool?.removeListener?.("createFail", onCreateFail)
  }
}

export type RunMigrationFn = (options?: {
  allOrNothing?: boolean
}) => Promise<void>
export type RevertMigrationFn = (moduleNames: string[]) => Promise<void>
export type GenerateMigrations = (moduleNames: string[]) => Promise<void>
export type GetLinkExecutionPlanner = () => ILinkMigrationsPlanner

export type MedusaModuleConfig = {
  [key: string | Modules]:
    | string
    | boolean
    | Partial<InternalModuleDeclaration | ExternalModuleDeclaration>
}

export type SharedResources = {
  database?: ModuleServiceInitializeOptions["database"] & {
    /**
     * {
     *   name?: string
     *   afterCreate?: Function
     *   min?: number
     *   max?: number
     *   refreshIdle?: boolean
     *   idleTimeoutMillis?: number
     *   reapIntervalMillis?: number
     *   returnToHead?: boolean
     *   priorityRange?: number
     *   log?: (message: string, logLevel: string) => void
     * }
     */
    pool?: Record<string, unknown>
  }
}

export async function loadModules(args: {
  modulesConfig: MedusaModuleConfig
  sharedContainer: MedusaContainer
  sharedResourcesConfig?: SharedResources
  migrationOnly?: boolean
  schemaOnly?: boolean
  loaderOnly?: boolean
  workerMode?: "shared" | "worker" | "server"
  cwd?: string
}) {
  const {
    modulesConfig,
    sharedContainer,
    sharedResourcesConfig,
    migrationOnly = false,
    schemaOnly = false,
    loaderOnly = false,
    workerMode = "shared" as ModuleBootstrapOptions["workerMode"],
    cwd,
  } = args

  const allModules = {} as any

  const modulesToLoad: {
    moduleKey: string
    defaultPath: string
    declaration: InternalModuleDeclaration | ExternalModuleDeclaration
    sharedContainer: MedusaContainer
    moduleDefinition: ModuleDefinition
    moduleExports?: ModuleExports
  }[] = []

  for (const moduleName of Object.keys(modulesConfig)) {
    const mod = modulesConfig[moduleName]
    let path: string
    let moduleExports: ModuleExports | undefined = undefined
    let declaration: any = {}
    let definition: Partial<ModuleDefinition> | undefined = undefined

    // TODO: We are keeping mod === false for backward compatibility for now
    if (mod === false || (isObject(mod) && "disable" in mod && mod.disable)) {
      continue
    }

    if (isObject(mod)) {
      const mod_ = mod as unknown as InternalModuleDeclaration
      path = mod_.resolve ?? MODULE_PACKAGE_NAMES[moduleName]
      definition = mod_.definition
      moduleExports = !isString(mod_.resolve)
        ? (mod_.resolve as ModuleExports)
        : undefined
      declaration = { ...mod }
      delete declaration.definition
    } else {
      path = MODULE_PACKAGE_NAMES[moduleName]
    }

    declaration.scope ??= MODULE_SCOPE.INTERNAL

    if (declaration.scope === MODULE_SCOPE.INTERNAL) {
      declaration.options ??= {}

      if (!declaration.options.database) {
        declaration.options[isSharedConnectionSymbol] = true
      }

      declaration.options.database ??= {
        ...sharedResourcesConfig?.database,
      }
      declaration.options.database.debug ??=
        sharedResourcesConfig?.database?.debug
    }

    /**
     * The Search Module does not discover its own definitions; the app loads them
     * off the file system (`search/`) and passes them in, like links.
     *
     * Inline ones go through the registry too, so the registry holds everything indexed and
     * not just what came off disk. The ingestion subscriber uses the registry to know what
     * events to listen to.
     */
    if (moduleName === Modules.SEARCH) {
      const configured = (declaration.options?.indexes ??
        []) as SearchTypes.SearchIndexDefinition[]

      for (const definition of configured) {
        MedusaModule.setSearchIndex(definition)
      }

      const registered = MedusaModule.getSearchIndexes()

      if (registered.length) {
        declaration.options = { ...declaration.options, indexes: registered }
      }
    }

    modulesToLoad.push({
      moduleKey: moduleName,
      defaultPath: path,
      declaration,
      sharedContainer,
      moduleDefinition: definition as ModuleDefinition,
      moduleExports,
    })
  }

  const loaded = (await MedusaModule.bootstrapAll(modulesToLoad, {
    migrationOnly,
    schemaOnly,
    loaderOnly,
    workerMode,
    cwd,
  })) as LoadedModule[]

  if (loaderOnly) {
    return allModules
  }

  for (const { moduleKey } of modulesToLoad) {
    const service = loaded.find((loadedModule) => loadedModule[moduleKey])?.[
      moduleKey
    ]
    if (!service) {
      throw new Error(`Module ${moduleKey} could not be loaded.`)
    }

    sharedContainer.register({
      [service.__definition.key]: asValue(service),
    })

    if (allModules[moduleKey] && !Array.isArray(allModules[moduleKey])) {
      allModules[moduleKey] = []
    }

    if (allModules[moduleKey]) {
      ;(allModules[moduleKey] as LoadedModule[]).push(service)
    } else {
      allModules[moduleKey] = service
    }
  }

  return allModules
}

async function initializeLinks({
  config,
  linkModules,
  injectedDependencies,
  moduleExports,
  migrationOnly = false,
  schemaOnly = false,
}) {
  try {
    let resources = moduleExports
    if (!resources) {
      const module = await dynamicImport(LinkModulePackage)
      if ("discoveryPath" in module) {
        const reExportedLoadedModule = await dynamicImport(module.discoveryPath)
        resources = reExportedLoadedModule.default ?? reExportedLoadedModule
      }
    }

    const { initialize, getMigrationPlanner } = resources

    const linkResolution = await initialize(
      config,
      linkModules,
      injectedDependencies,
      undefined,
      migrationOnly,
      schemaOnly
    )

    return {
      remoteLink: new Link(),
      linkResolution,
      getMigrationPlanner,
    }
  } catch (err) {
    console.warn("Error initializing link modules.", err)
    return {
      remoteLink: undefined,
      linkResolution: undefined,
      getMigrationPlanner: () => void 0,
    }
  }
}

function isMedusaModule(mod) {
  return typeof mod?.initialize === "function"
}

/**
 * Cleans and merges the modules' schemas into the query graph's type
 * definitions. Also run at build time, to precompute them.
 */
export function mergeLoadedSchema(loadedSchema: string) {
  const defaultMedusaSchema = `
    scalar DateTime
    scalar JSON
    directive @enumValue(value: String) on ENUM_VALUE
  `
  const { schema: cleanedSchema, notFound } = GraphQLUtils.cleanGraphQLSchema(
    defaultMedusaSchema + loadedSchema
  )
  return {
    typeDefs: GraphQLUtils.mergeTypeDefs(cleanedSchema),
    notFound,
  }
}

let lastMergedSchemaInput: string | undefined

/**
 * The schema input the query graph was last built from, as merged (in the
 * order the joiner configs were registered). Lets a build step precompute
 * exactly what the app merges at boot.
 */
export function getLastMergedSchemaInput() {
  return lastMergedSchemaInput
}

/**
 * The current joiner configs' schemas, sorted by service name, then schema
 * text. Modules load concurrently, so joiner configs register in a varying
 * order: this is the same text whatever that order was. A build precomputes
 * the query graph schema from it, so that two builds of the same app merge
 * the same input and give the same type definitions.
 */
export function getSortedLoadedSchema(): string {
  return MedusaModule.getAllJoinerConfigs()
    .map((joinerConfig) => ({
      key: joinerConfig?.serviceName ?? "",
      schema: joinerConfig?.schema ?? "",
    }))
    .sort((a, b) =>
      a.key === b.key
        ? a.schema.localeCompare(b.schema)
        : a.key.localeCompare(b.key)
    )
    .map(({ schema }) => schema)
    .join("\n")
}

/**
 * Hash of the current joiner configs' schemas, for matching them against a
 * build manifest's `graphqlSchema.inputHash`. Taken over the sorted schemas,
 * so it doesn't depend on the order the joiner configs registered in. At boot
 * the merge itself still uses the registration order.
 */
export function getLoadedSchemaHash(): string {
  return createHash("sha1").update(getSortedLoadedSchema()).digest("hex")
}

/**
 * @internal exported for tests
 */
export function cleanAndMergeSchema(loadedSchema: string) {
  lastMergedSchemaInput = loadedSchema

  const precomputed = getBuildManifest()?.graphqlSchema
  if (precomputed && precomputed.inputHash === getLoadedSchemaHash()) {
    return {
      schema: GraphQLUtils.buildASTSchema(
        GraphQLUtils.parse(precomputed.typeDefs)
      ),
      notFound: precomputed.notFound,
    }
  }

  const { typeDefs, notFound } = mergeLoadedSchema(loadedSchema)
  return {
    schema: GraphQLUtils.makeExecutableSchema({ typeDefs }),
    notFound,
  }
}

/**
 * @internal exported for tests
 */
export function getLoadedSchema(): string {
  return MedusaModule.getAllJoinerConfigs()
    .map((joinerConfig) => joinerConfig?.schema ?? "")
    .join("\n")
}

export type MedusaAppOutput = {
  modules: Record<string, LoadedModule | LoadedModule[]>
  link: Link | undefined
  query: RemoteQueryFunction
  entitiesMap?: Record<string, any>
  gqlSchema?: GraphQLUtils.GraphQLSchema
  notFound?: Record<string, Record<string, string>>
  runMigrations: RunMigrationFn
  revertMigrations: RevertMigrationFn
  generateMigrations: GenerateMigrations
  linkMigrationExecutionPlanner: GetLinkExecutionPlanner
  onApplicationShutdown: () => Promise<void>
  onApplicationPrepareShutdown: () => Promise<void>
  onApplicationStart: () => Promise<void>
  sharedContainer?: MedusaContainer
}

export type MedusaAppOptions = {
  workerMode?: "shared" | "worker" | "server"
  sharedContainer?: MedusaContainer
  sharedResourcesConfig?: SharedResources
  loadedModules?: LoadedModule[]
  medusaConfigPath?: string
  modulesConfigFileName?: string
  modulesConfig?: MedusaModuleConfig
  linkModules?: RegisterModuleJoinerConfig | RegisterModuleJoinerConfig[]
  injectedDependencies?: any
  onApplicationStartCb?: () => void
  /**
   * Forces the modules bootstrapper to only run the modules loaders and return prematurely
   */
  loaderOnly?: boolean
  /**
   * Only partially load modules to retrieve their module joiner configs and run their loaders.
   * Useful for migrations.
   */
  migrationOnly?: boolean
  /**
   * Only partially load modules to retrieve their module joiner configs without running loaders.
   * Useful for type generation.
   */
  schemaOnly?: boolean
  cwd?: string
}

async function MedusaApp_({
  sharedContainer,
  sharedResourcesConfig,
  medusaConfigPath,
  modulesConfigFileName,
  modulesConfig,
  linkModules,
  injectedDependencies = {},
  migrationOnly = false,
  schemaOnly = false,
  loaderOnly = false,
  workerMode = "shared",
  cwd = process.cwd(),
}: MedusaAppOptions = {}): Promise<MedusaAppOutput> {
  const sharedContainer_ = createMedusaContainer({}, sharedContainer)

  const config = sharedContainer_.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE,
    {
      allowUnregistered: true,
    }
  ) as ConfigModule
  const logger = sharedContainer_.resolve(ContainerRegistrationKeys.LOGGER, {
    allowUnregistered: true,
  }) as Logger

  const discovered = await discoverFeatureFlagsFromDir(cwd)
  for (const def of discovered) {
    registerFeatureFlag({
      flag: def as FlagSettings,
      projectConfigFlags: config?.featureFlags ?? {},
      router: FeatureFlag,
      logger,
    })
  }

  const onApplicationShutdown = async () => {
    await promiseAll([
      MedusaModule.onApplicationShutdown(),
      sharedContainer_.dispose(),
    ])
  }

  const onApplicationPrepareShutdown = async () => {
    await promiseAll([MedusaModule.onApplicationPrepareShutdown()])
  }

  const onApplicationStart = async () => {
    await MedusaModule.onApplicationStart()
  }

  const modules: MedusaModuleConfig =
    modulesConfig ??
    (
      await dynamicImport(
        medusaConfigPath ?? cwd + (modulesConfigFileName ?? "/modules-config")
      )
    ).default

  const dbData = ModulesSdkUtils.loadDatabaseConfig(
    "medusa",
    sharedResourcesConfig as ModuleServiceInitializeOptions,
    true
  )!

  if (
    sharedResourcesConfig?.database?.connection &&
    !injectedDependencies[ContainerRegistrationKeys.PG_CONNECTION]
  ) {
    injectedDependencies[ContainerRegistrationKeys.PG_CONNECTION] =
      sharedResourcesConfig.database.connection
  } else if (
    dbData.clientUrl &&
    !injectedDependencies[ContainerRegistrationKeys.PG_CONNECTION]
  ) {
    injectedDependencies[ContainerRegistrationKeys.PG_CONNECTION] =
      ModulesSdkUtils.createPgConnection({
        ...(sharedResourcesConfig?.database ?? {}),
        ...dbData,
      })
  }

  // remove the link module from the modules
  const linkModule = modules[LinkModulePackage] ?? modules[Modules.LINK]
  delete modules[LinkModulePackage]
  delete modules[Modules.LINK]

  let linkModuleOrOptions:
    | Partial<ModuleServiceInitializeOptions>
    | Partial<ModuleBootstrapDeclaration> = {}

  if (isObject(linkModule)) {
    linkModuleOrOptions = linkModule
  }

  for (const injectedDependency of Object.keys(injectedDependencies)) {
    sharedContainer_.register({
      [injectedDependency]: asValue(injectedDependencies[injectedDependency]),
    })
  }

  const allModules = await loadModules({
    modulesConfig: modules,
    sharedContainer: sharedContainer_,
    sharedResourcesConfig: { database: dbData },
    migrationOnly,
    schemaOnly,
    loaderOnly,
    workerMode,
    cwd,
  })

  if (loaderOnly) {
    async function query(...args: any[]) {
      throw new Error("Querying not allowed in loaderOnly mode")
    }
    query.graph = query
    query.gql = query

    return {
      onApplicationShutdown,
      onApplicationPrepareShutdown,
      onApplicationStart,
      modules: allModules,
      link: undefined,
      query: query as unknown as RemoteQueryFunction,
      runMigrations: async () => {
        throw new Error("Migrations not allowed in loaderOnly mode")
      },
      revertMigrations: async () => {
        throw new Error("Revert migrations not allowed in loaderOnly mode")
      },
      generateMigrations: async () => {
        throw new Error("Generate migrations not allowed in loaderOnly mode")
      },
      linkMigrationExecutionPlanner: () => {
        throw new Error(
          "Migrations planner is not avaibable in loaderOnly mode"
        )
      },
    }
  }

  // Share Event bus with link modules
  injectedDependencies[Modules.EVENT_BUS] = sharedContainer_.resolve(
    Modules.EVENT_BUS,
    {
      allowUnregistered: true,
    }
  )

  linkModules ??= []
  if (!Array.isArray(linkModules)) {
    linkModules = [linkModules]
  }
  linkModules.push(...MedusaModule.getCustomLinks())

  const allLoadedJoinerConfigs = MedusaModule.getAllJoinerConfigs()
  for (let linkIdx = 0; linkIdx < linkModules.length; linkIdx++) {
    const customLink: any = linkModules[linkIdx]
    if (typeof customLink === "function") {
      linkModules[linkIdx] = customLink(allLoadedJoinerConfigs)
    }
  }

  const { remoteLink, getMigrationPlanner } = await initializeLinks({
    config: linkModuleOrOptions,
    linkModules,
    injectedDependencies,
    moduleExports: isMedusaModule(linkModule) ? linkModule : undefined,
    migrationOnly,
    schemaOnly,
  })

  const loadedSchema = getLoadedSchema()
  const { schema, notFound } = cleanAndMergeSchema(loadedSchema)
  const entitiesMap = schema.getTypeMap() as unknown as Map<string, any>
  const relationMap = GraphQLUtils.extractRelationsFromGQL(entitiesMap)

  const modulesLoaded = MedusaModule.getLoadedModules().map(
    (mod) => Object.values(mod)[0]
  )

  const applyMigration = async ({
    modulesNames,
    action = "run",
    allOrNothing = false,
  }: {
    modulesNames: string[]
    action?: "run" | "revert" | "generate"
    allOrNothing?: boolean
  }): Promise<{ name: string; path: string }[] | void> => {
    const moduleResolutions = Array.from(new Set(modulesNames)).map(
      (moduleName) => {
        return {
          moduleName,
          resolution: MedusaModule.getModuleResolutions(moduleName),
        }
      }
    )

    const missingModules = moduleResolutions
      .filter(({ resolution }) => !resolution)
      .map(({ moduleName }) => moduleName)

    if (missingModules.length) {
      const error = new MedusaError(
        MedusaError.Types.UNKNOWN_MODULES,
        `Cannot ${action} migrations for unknown module(s) ${missingModules.join(
          ","
        )}`,
        MedusaError.Codes.UNKNOWN_MODULES
      )
      error["allModules"] = Object.keys(allModules)
      throw error
    }

    let executedResolutions: [any, string[]][] = [] // [moduleResolution, migration names[]]

    const lockKnex = ModulesSdkUtils.createPgConnection({
      ...dbData,
      pool: { min: 1, max: 1 },
    })

    const run = async (
      { resolution: moduleResolution },
      migrationNames?: string[]
    ) => {
      if (
        !moduleResolution.options?.database &&
        moduleResolution.moduleDeclaration?.scope === MODULE_SCOPE.INTERNAL
      ) {
        moduleResolution.options ??= {}
        moduleResolution.options.database = {
          ...(sharedResourcesConfig?.database ?? {}),
        }
        ;(moduleResolution as any).options.database.debug ??=
          sharedResourcesConfig?.database?.debug
      }

      const migrationOptions: MigrationOptions = {
        moduleKey: moduleResolution.definition.key,
        modulePath: moduleResolution.resolutionPath as string,
        container: sharedContainer,
        options: moduleResolution.options,
        moduleExports: moduleResolution.moduleExports as ModuleExports,
        cwd,
      }

      const lockKey = `db-module-migration:${migrationOptions.moduleKey}`

      await lockKnex.transaction(async (trx) => {
        await trx.raw(`SELECT pg_advisory_xact_lock(hashtext(?))`, [lockKey])

        if (action === "revert") {
          await MedusaModule.migrateDown(migrationOptions, migrationNames)
        } else if (action === "run") {
          const ranMigrationsResult =
            await MedusaModule.migrateUp(migrationOptions)

          // Store for revert if anything goes wrong later
          executedResolutions.push([
            moduleResolution,
            ranMigrationsResult?.map((r) => r.name) ?? [],
          ])
        } else {
          await MedusaModule.migrateGenerate(migrationOptions)
        }
      })
    }

    const concurrency = parseInt(process.env.DB_MIGRATION_CONCURRENCY ?? "1")
    try {
      await verifyMigrationConnection(lockKnex)

      const results = await executeWithConcurrency(
        moduleResolutions.map((a) => () => run(a)),
        concurrency
      )
      const rejections = results.filter(
        (result) => result.status === "rejected"
      )
      if (rejections.length) {
        throw new Error(
          `Some migrations failed to ${action}: ${rejections
            .map((r) => r.reason)
            .join(", ")}`
        )
      }
    } catch (error) {
      if (allOrNothing) {
        action = "revert"
        await executeWithConcurrency(
          executedResolutions.map(
            ([resolution, migrationNames]) =>
              () =>
                run({ resolution }, migrationNames)
          ),
          concurrency
        )
      }
      throw error
    } finally {
      await lockKnex.destroy()
    }
  }

  const runMigrations: RunMigrationFn = async (
    { allOrNothing = false }: { allOrNothing?: boolean } = {
      allOrNothing: false,
    }
  ): Promise<void> => {
    await applyMigration({
      modulesNames: Object.keys(allModules),
      allOrNothing,
    })
  }

  const revertMigrations: RevertMigrationFn = async (
    modulesNames
  ): Promise<void> => {
    await applyMigration({
      modulesNames,
      action: "revert",
    })
  }

  const generateMigrations: GenerateMigrations = async (
    modulesNames
  ): Promise<void> => {
    await applyMigration({
      modulesNames,
      action: "generate",
    })
  }

  const getMigrationPlannerFn = () => {
    const options: Partial<ModuleServiceInitializeOptions> =
      "scope" in linkModuleOrOptions
        ? { ...linkModuleOrOptions.options }
        : {
            ...(linkModuleOrOptions as Partial<ModuleServiceInitializeOptions>),
          }

    options.database ??= {
      ...sharedResourcesConfig?.database,
    }
    options.database.debug ??= sharedResourcesConfig?.database?.debug

    return getMigrationPlanner(options, linkModules)
  }

  const indexModule = sharedContainer_.resolve(Modules.INDEX, {
    allowUnregistered: true,
  }) as IIndexService

  const searchModule = sharedContainer_.resolve(Modules.SEARCH, {
    allowUnregistered: true,
  }) as ISearchModuleService

  return {
    onApplicationShutdown,
    onApplicationPrepareShutdown,
    onApplicationStart,
    modules: allModules,
    link: remoteLink,
    query: createQuery({
      modulesLoaded,
      relationMap,
      indexModule,
      searchModule,
      container: sharedContainer_,
    }) as any, // TODO: rm any once we remove the old RemoteQueryFunction and rely on the Query object instead,
    entitiesMap,
    gqlSchema: schema,
    notFound,
    runMigrations,
    revertMigrations,
    generateMigrations,
    linkMigrationExecutionPlanner: getMigrationPlannerFn,
    sharedContainer: sharedContainer_,
  }
}

export async function MedusaApp(
  options: MedusaAppOptions = {}
): Promise<MedusaAppOutput> {
  return await MedusaApp_(options)
}

export async function MedusaAppMigrateUp(
  options: MedusaAppOptions & { allOrNothing?: boolean } = {}
): Promise<void> {
  const migrationOnly = true

  const { runMigrations } = await MedusaApp_({
    ...options,
    migrationOnly,
  })

  await runMigrations({ allOrNothing: options.allOrNothing }).finally(
    MedusaModule.clearInstances
  )
}

export async function MedusaAppMigrateDown(
  moduleNames: string[],
  options: MedusaAppOptions = {}
): Promise<void> {
  const migrationOnly = true

  const { revertMigrations } = await MedusaApp_({
    ...options,
    migrationOnly,
  })

  await revertMigrations(moduleNames).finally(MedusaModule.clearInstances)
}

export async function MedusaAppMigrateGenerate(
  moduleNames: string[],
  options: MedusaAppOptions = {}
): Promise<void> {
  const migrationOnly = true

  const { generateMigrations } = await MedusaApp_({
    ...options,
    migrationOnly,
  })

  await generateMigrations(moduleNames).finally(MedusaModule.clearInstances)
}

export async function MedusaAppGetLinksExecutionPlanner(
  options: MedusaAppOptions = {}
): Promise<ILinkMigrationsPlanner> {
  const migrationOnly = true

  const { linkMigrationExecutionPlanner } = await MedusaApp_({
    ...options,
    migrationOnly,
  })

  return linkMigrationExecutionPlanner()
}
