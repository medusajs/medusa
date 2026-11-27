/**
 * Collects the build manifest for a bundled build. Runs in its own process
 * from the compiled application (`node collect-runner.js <output.json>` with
 * the build output as cwd), without a database: modules load schema-only, as
 * for type generation, and resource files are imported to read their exports.
 */
// Must load first: records lookups made while the framework itself loads
import "./record-disk-lookups"
import { LinkLoader, MedusaAppLoader } from "@medusajs/framework"
import {
  getLastMergedSchemaInput,
  getLoadedSchemaHash,
  MedusaModule,
  mergeLoadedSchema,
} from "@medusajs/framework/modules-sdk"
import {
  WorkflowManager,
  WorkflowScheduler,
} from "@medusajs/framework/orchestration"
import {
  BuildManifest,
  ContainerRegistrationKeys,
  dynamicImport,
  getDefinedFileConfig,
  getResolvedPlugins,
  GraphQLUtils,
  HOOK_REGISTRATIONS_KEY,
  isExcludedResourceFile,
  mergePluginModules,
  Modules,
  readDirRecursive,
  resolveExports,
  setModuleLoader,
} from "@medusajs/framework/utils"
import { writeFileSync } from "fs"
import path, { join, parse } from "path"
import { initializeContainer } from "../../../loaders"
import { environmentValues, findEnvironmentValue } from "./environment-values"
import { toManifestJoinerConfig } from "./manifest-joiner-config"
import { buildWorkflowManifest } from "./workflow-manifest"

const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
  "HEAD",
]

/**
 * Modules that always load at boot:
 * - the core bootstrap calls them (subscribers, the defaults workflow)
 * - they set up shared runtime state in their loaders or lifecycle hooks
 *   (e.g. the workflow engine provides the job scheduler's storage). Hooks
 *   aren't visible on schema-only modules, so this can't be detected here.
 */
const EAGER_MODULES: string[] = [
  Modules.EVENT_BUS,
  Modules.STORE,
  Modules.SALES_CHANNEL,
  Modules.API_KEY,
  Modules.WORKFLOW_ENGINE,
  Modules.SETTINGS,
  Modules.SEARCH,
  Modules.INDEX,
]

/**
 * Files workflows are defined in are attributed to the first stack frame
 * outside of the workflow framework itself.
 */
const FRAMEWORK_FRAME =
  /[\\/](orchestration|workflows-sdk|utils|framework)[\\/]dist[\\/]|node:internal|collect-runner/

const isPlainData = (value: unknown) => {
  try {
    const json = JSON.stringify(value)
    return json !== undefined && JSON.stringify(JSON.parse(json)) === json
  } catch {
    return false
  }
}

const isSourceFile = (name: string) =>
  /\.(js|ts)$/.test(name) && !name.endsWith(".d.ts")

async function listFiles(dir: string) {
  const entries = await readDirRecursive(dir, { ignoreMissing: true })
  return entries
    .filter(
      (entry) =>
        !entry.isDirectory() &&
        isSourceFile(entry.name) &&
        // Same exclusions as the runtime's resource discovery
        !isExcludedResourceFile(entry.name)
    )
    .map((entry) => join(entry.path, entry.name))
    .filter((file) => !file.includes("__tests__"))
}

async function main() {
  const [outputFile] = process.argv.slice(2)
  const directory = process.cwd()
  const diskLookups = (global as any).__MEDUSA_DISK_LOOKUPS__ as {
    resolutions: Record<string, string>
    reads: Set<string>
  }

  // Record every file the framework imports, with its exports
  const imported = new Map<string, Record<string, any>>()
  setModuleLoader({
    canLoad: (file) => path.isAbsolute(file),
    import: async (file) => {
      const fileExports = resolveExports(require(file))
      imported.set(file, fileExports)
      return fileExports
    },
  })

  // Scheduled workflows register their schedule when defined: nothing is
  // scheduled during collection, which only records them
  WorkflowScheduler.setStorage({
    schedule: async () => {},
    remove: async () => {},
    removeAll: async () => {},
  } as any)

  // Record which file defines each workflow, and which registers each hook
  const workflowFiles = new Map<string, string>()
  const scheduledWorkflows = new Set<string>()
  const originalRegister = WorkflowManager.register
  WorkflowManager.register = function (
    this: typeof WorkflowManager,
    workflowId: string
  ) {
    const previous = Error.prepareStackTrace
    Error.prepareStackTrace = (_, stack) => stack
    const stack = new Error().stack as unknown as NodeJS.CallSite[]
    Error.prepareStackTrace = previous
    const file = stack
      .map((site) => site.getFileName())
      .find((name) => name && !FRAMEWORK_FRAME.test(name))
    if (file && !workflowFiles.has(workflowId)) {
      workflowFiles.set(workflowId, file)
    }
    if ((arguments[3] as { schedule?: unknown } | undefined)?.schedule) {
      scheduledWorkflows.add(workflowId)
    }
    return originalRegister.apply(this, arguments as any)
  } as typeof WorkflowManager.register
  ;(global as any)[HOOK_REGISTRATIONS_KEY] = []

  const container = await initializeContainer(directory, {
    skipDbConnection: true,
    // Run-time secrets (JWT, cookie) aren't set at build time, as for a plain build
    throwOnValidationError: false,
  })
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const configModule = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  const plugins = await getResolvedPlugins(directory, configModule, true)
  mergePluginModules(configModule, plugins, directory)

  await new LinkLoader(
    plugins.map((plugin) => join(plugin.resolve, "links")),
    logger
  ).load()

  const { modules } = await new MedusaAppLoader().load({
    registerInContainer: false,
    schemaOnly: true,
  })

  // Import the resources the loaders would: core first, then plugins/app
  const medusaDist = path.resolve(__dirname, "../../..")
  const apiDirs = [
    join(medusaDist, "api"),
    ...plugins.map((p) => join(p.resolve, "api")),
  ]
  const subscriberDirs = [
    join(medusaDist, "subscribers"),
    ...plugins.map((p) => join(p.resolve, "subscribers")),
  ]
  const workflowDirs = plugins.map((p) => join(p.resolve, "workflows"))

  for (const dir of apiDirs) {
    for (const file of await listFiles(dir)) {
      const { name } = parse(file)
      const segments = file.slice(dir.length).split(path.sep)
      const isRoute =
        name === "route" && !segments.some((segment) => segment.startsWith("_"))
      const isMiddlewares = name === "middlewares" && path.dirname(file) === dir
      if (isRoute || isMiddlewares) {
        await dynamicImport(file)
      }
    }
  }
  for (const dir of [...subscriberDirs, ...workflowDirs]) {
    for (const file of await listFiles(dir)) {
      if (!dir.endsWith("workflows") && parse(file).name === "index") {
        continue
      }
      await dynamicImport(file)
    }
  }

  const manifest: BuildManifest = {
    routes: {},
    subscribers: {},
    middlewares: {},
    workflows: {},
    lazyWorkflowFiles: [],
    workflowHooks: {},
    lazyModules: {},
  }
  const kept: Record<string, string> = {}
  // What the manifest copies out of evaluated files was computed with the
  // build's environment. Anything holding one of its values is not stored:
  // the file or module then loads at boot as it would unbundled, reading the
  // run-time environment, and the value stays out of the bundle.
  const fromEnvironment = environmentValues()
  const environmentValueIn = (data: unknown) =>
    findEnvironmentValue(data, fromEnvironment)?.name

  for (const [file, fileExports] of imported) {
    if (getDefinedFileConfig(file)) {
      continue
    }
    const { name } = parse(file)

    if (name === "middlewares" && file.includes(`${path.sep}api${path.sep}`)) {
      const config = fileExports.default
      if (!config || config.errorHandler) {
        kept[file] = "middlewares: has an error handler"
        continue
      }
      // Audit settings can hold functions and are read when the file is
      // registered: a file that has any is imported at boot
      if (
        config.audit !== undefined ||
        (config.routes ?? []).some((route) => route.audit !== undefined)
      ) {
        kept[file] = "middlewares: has audit settings"
        continue
      }
      const routes: NonNullable<
        BuildManifest["middlewares"]
      >[string]["routes"] = []
      let lazy = true
      for (const route of config.routes ?? []) {
        if (
          route.additionalDataValidator !== undefined ||
          (route.policies !== undefined && !isPlainData(route.policies)) ||
          (route.bodyParser !== undefined && !isPlainData(route.bodyParser))
        ) {
          lazy = false
          break
        }
        routes.push({
          matcher:
            route.matcher instanceof RegExp
              ? { regexp: route.matcher.source, flags: route.matcher.flags }
              : String(route.matcher),
          ...(route.methods !== undefined && { methods: route.methods }),
          ...(route.policies !== undefined && { policies: route.policies }),
          ...(route.bodyParser !== undefined && {
            bodyParser: route.bodyParser,
          }),
          middlewareArity: (route.middlewares ?? []).map(
            (fn: Function) => fn.length
          ),
        })
      }
      const variable = lazy ? environmentValueIn(routes) : undefined
      if (variable) {
        kept[file] = `middlewares: route config holds the value of ${variable}`
      } else if (lazy) {
        manifest.middlewares![file] = { routes }
      } else {
        kept[file] = "middlewares: route config isn't plain data"
      }
    } else if (name === "route") {
      manifest.routes![file] = {
        methods: Object.keys(fileExports).filter(
          (key) =>
            HTTP_METHODS.includes(key) && typeof fileExports[key] === "function"
        ),
        ...("AUTHENTICATE" in fileExports && {
          authenticate: !!fileExports.AUTHENTICATE,
        }),
        ...("CORS" in fileExports && { cors: !!fileExports.CORS }),
      }
    } else if (
      file.includes(`${path.sep}subscribers${path.sep}`) &&
      typeof fileExports.default === "function" &&
      fileExports.config
    ) {
      const variable = environmentValueIn(fileExports.config)
      if (variable) {
        kept[file] = `subscriber: config holds the value of ${variable}`
      } else if (isPlainData(fileExports.config)) {
        manifest.subscribers![file] = {
          config: fileExports.config,
          handlerName: fileExports.default.name,
        }
      } else {
        kept[file] = "subscriber: config isn't plain data"
      }
    }
  }

  // Workflows load on first use; files that define them aren't imported at
  // boot. Files that only register hooks load before the workflow first runs.
  const workflowManifest = buildWorkflowManifest({
    workflowFiles,
    scheduledWorkflows,
    hookRegistrations: (global as any)[HOOK_REGISTRATIONS_KEY],
    workflowDirs,
    hasFileConfig: (file) => !!getDefinedFileConfig(file),
  })
  manifest.workflows = workflowManifest.workflows
  manifest.lazyWorkflowFiles = workflowManifest.lazyWorkflowFiles
  manifest.workflowHooks = workflowManifest.workflowHooks
  Object.assign(kept, workflowManifest.kept)

  // The query graph schema, as merged while the modules loaded
  const schemaInput = getLastMergedSchemaInput()
  if (schemaInput !== undefined) {
    const merged = mergeLoadedSchema(schemaInput)
    manifest.graphqlSchema = {
      inputHash: getLoadedSchemaHash(),
      typeDefs: GraphQLUtils.print(merged.typeDefs),
      notFound: merged.notFound,
    }
  }

  // The module's definition (`Module(key, { service, loaders })`): modules
  // given by path export it from there
  const definitionOf = (resolution: any): any => {
    try {
      const exported =
        resolution.moduleExports ??
        (resolution.resolutionPath
          ? require(resolution.resolutionPath)
          : undefined)
      return exported?.default ?? exported
    } catch {
      return undefined
    }
  }
  // Lifecycle hooks are an instance field (`__hooks = { ... }`), so they're
  // not on the schema-only service: look for them in the class source
  const declaresHooks = (service: unknown): boolean => {
    for (
      let cls: any = service;
      typeof cls === "function" && cls !== Function.prototype;
      cls = Object.getPrototypeOf(cls)
    ) {
      if (/\b__hooks\b/.test(Function.prototype.toString.call(cls))) {
        return true
      }
    }
    return false
  }
  // Modules with loaders or lifecycle hooks run them at boot and shutdown.
  // Loaders can persist state that other code reads directly (e.g. payment
  // and fulfillment providers are registered in the database), and hooks
  // start and stop shared resources: deferring either changes behaviour.
  const modulesWithLoaders = new Set<string>()
  const modulesWithHooks = new Set<string>()
  for (const resolution of MedusaModule.getAllModuleResolutions() as any[]) {
    const definition = definitionOf(resolution)
    if (definition?.loaders?.length) {
      modulesWithLoaders.add(resolution.definition.key)
    }
    if (declaresHooks(definition?.service)) {
      modulesWithHooks.add(resolution.definition.key)
    }
  }

  // Modules that boot doesn't need load on first use
  for (const [key, service] of Object.entries(modules ?? {})) {
    if (Array.isArray(service) || !service) {
      continue
    }
    if (EAGER_MODULES.includes(key)) {
      continue
    }
    if (modulesWithHooks.has(key)) {
      kept[`module:${key}`] = "has lifecycle hooks"
      continue
    }
    if (modulesWithLoaders.has(key)) {
      kept[`module:${key}`] = "has loaders"
      continue
    }
    const joinerConfig = MedusaModule.getJoinerConfig(key) ?? null
    if (joinerConfig && !isPlainData(joinerConfig)) {
      kept[`module:${key}`] = "joiner config isn't plain data"
      continue
    }
    const stored = toManifestJoinerConfig(joinerConfig as any)
    const variable = environmentValueIn(stored)
    if (variable) {
      kept[`module:${key}`] = `joiner config holds the value of ${variable}`
      continue
    }
    manifest.lazyModules![key] = { joinerConfig: stored as any }
  }

  // Where each module's code lives: its providers and loaders load by path
  // when it boots, so the bundle includes them all
  const moduleDirs = MedusaModule.getAllModuleResolutions()
    .map((resolution) => resolution.resolutionPath)
    .filter((resolutionPath): resolutionPath is string => !!resolutionPath)
    .map((resolutionPath) => {
      try {
        return path.dirname(require.resolve(resolutionPath))
      } catch {
        return undefined
      }
    })
    .filter(Boolean)

  writeFileSync(
    outputFile,
    JSON.stringify({
      manifest,
      kept,
      moduleDirs,
      pluginDirs: plugins.map((plugin) => plugin.resolve),
      resolutions: diskLookups.resolutions,
      reads: [...diskLookups.reads],
      loaded: Object.keys(require.cache),
      configured: configuredResolves(configModule),
    })
  )
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error)
    process.exit(1)
  }
)

/**
 * Every `resolve` the configuration names (modules, their providers,
 * plugins), wherever it is nested.
 */
function configuredResolves(config: unknown): string[] {
  const found = new Set<string>()
  const seen = new Set<unknown>()
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object" || seen.has(value)) {
      return
    }
    seen.add(value)
    for (const [key, child] of Object.entries(value)) {
      if (key === "resolve" && typeof child === "string") {
        found.add(child)
      } else {
        walk(child)
      }
    }
  }
  walk(config)
  return [...found]
}
