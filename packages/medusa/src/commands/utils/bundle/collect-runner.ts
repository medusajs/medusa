/**
 * Collects the build manifest for a bundled build. Runs in its own process
 * from the compiled application (`node collect-runner.js <output.json>` with
 * the build output as cwd), without a database: modules load schema-only, as
 * for type generation, and resource files (routes, subscribers, workflows,
 * hooks) are read from their source, not loaded. With
 * `MEDUSA_BUNDLE_VERIFY_MANIFEST=true` they are also loaded, to compare what
 * reading found with what loading finds.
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
  getDefinedFileConfig,
  getResolvedPlugins,
  GraphQLUtils,
  HOOK_REGISTRATIONS_KEY,
  mergePluginModules,
  Modules,
  resolveExports,
  setModuleLoader,
} from "@medusajs/framework/utils"
import { writeFileSync } from "fs"
import { createRequire } from "module"
import path, { join } from "path"
import { initializeContainer } from "../../../loaders"
import { collectByLoading } from "./collect-by-loading"
import { environmentValues, findEnvironmentValue } from "./environment-values"
import { isPlainData } from "./plain-data"
import { toManifestJoinerConfig } from "./manifest-joiner-config"
import { loadTypeScript, ReadResources, readResources } from "./resource-reader"
import { compareDiscoveries, ManifestVerification } from "./verify-manifest"
import { buildWorkflowManifest } from "./workflow-manifest"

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
]

/**
 * Files workflows are defined in are attributed to the first stack frame
 * outside of the workflow framework itself.
 */
const FRAMEWORK_FRAME =
  /[\\/](orchestration|workflows-sdk|utils|framework)[\\/]dist[\\/]|node:internal|collect-runner/

async function main() {
  const [outputFile] = process.argv.slice(2)
  const directory = process.cwd()
  const diskLookups = (global as any).__MEDUSA_DISK_LOOKUPS__ as {
    resolutions: Record<string, string>
    reads: Set<string>
  }

  // Verifying the manifest also loads the resource files, as collection did
  // before they were read: record every file the framework imports, with its
  // exports
  const verify = process.env.MEDUSA_BUNDLE_VERIFY_MANIFEST === "true"
  const imported = new Map<string, Record<string, any>>()
  if (verify) {
    setModuleLoader({
      canLoad: (file) => path.isAbsolute(file),
      import: async (file) => {
        const fileExports = resolveExports(require(file))
        imported.set(file, fileExports)
        return fileExports
      },
    })
  }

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

  // The resources the loaders would load: core first, then plugins/app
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

  // Workflows and hooks are defined by Medusa's own workflows and by plugins
  // and the app
  const workflowScanDirs = [
    ...coreFlowsDirs(medusaDist),
    ...plugins.map((plugin) => plugin.resolve),
  ]

  // Workflows and hooks registered while the modules loaded are known as is
  const moduleHookRegistrations: { workflowId: string; file?: string }[] = [
    ...(global as any)[HOOK_REGISTRATIONS_KEY],
  ]

  // Read the resource files instead of loading them: code in them that fails
  // or has side effects when loaded doesn't matter. Middlewares and files
  // that can't be read load at boot.
  const ts = loadTypeScript()
  if (!ts) {
    // stderr reaches the build's output; the logger's stdout doesn't
    console.warn(
      'The application\'s routes, subscribers and workflows could not be read, so they all load when the app starts: no TypeScript compiler API was found. Install "typescript" below version 7, or "@typescript/typescript6" next to TypeScript 7.'
    )
  }
  const read: ReadResources = ts
    ? readResources({ ts, apiDirs, subscriberDirs, workflowScanDirs })
    : {
        routes: {},
        subscribers: {},
        workflowFiles: new Map(),
        scheduledWorkflows: new Set(),
        hookRegistrations: [],
        fileConfigured: new Set(),
        unreadable: {},
      }

  const manifest: BuildManifest = {
    routes: read.routes,
    subscribers: read.subscribers,
    middlewares: {},
    workflows: {},
    lazyWorkflowFiles: [],
    workflowHooks: {},
    lazyModules: {},
  }
  const kept: Record<string, string> = { ...read.unreadable }
  // What the manifest copies out of evaluated modules was computed with the
  // build's environment. Anything holding one of its values is not stored:
  // the module then loads at boot as it would unbundled, reading the
  // run-time environment, and the value stays out of the bundle.
  const fromEnvironment = environmentValues()
  const environmentValueIn = (data: unknown) =>
    findEnvironmentValue(data, fromEnvironment)?.name

  // Workflows load on first use; files that define them aren't imported at
  // boot. Files that only register hooks load before the workflow first runs.
  const allWorkflowFiles = new Map(workflowFiles)
  for (const [id, file] of read.workflowFiles) {
    if (!allWorkflowFiles.has(id)) {
      allWorkflowFiles.set(id, file)
    }
  }
  const workflowManifest = buildWorkflowManifest({
    workflowFiles: allWorkflowFiles,
    scheduledWorkflows: new Set([
      ...scheduledWorkflows,
      ...read.scheduledWorkflows,
    ]),
    hookRegistrations: [...moduleHookRegistrations, ...read.hookRegistrations],
    workflowDirs,
    hasFileConfig: (file) =>
      read.fileConfigured.has(file) || !!getDefinedFileConfig(file),
    eagerFiles: Object.keys(read.unreadable),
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

  // Every file the manifest points at: the bundler finds the packages to
  // scan into the bundle from the files loaded
  const loaded = new Set(Object.keys(require.cache))
  for (const file of [
    // Medusa's own workflows, also when nothing in them could be read
    ...coreFlowsEntries(medusaDist),
    ...Object.keys(manifest.routes ?? {}),
    ...Object.keys(manifest.subscribers ?? {}),
    ...Object.values(manifest.workflows ?? {}),
    ...Object.values(manifest.workflowHooks ?? {}).flat(),
    ...(manifest.lazyWorkflowFiles ?? []),
  ]) {
    loaded.add(file)
  }

  const output = {
    manifest,
    kept,
    unreadable: read.unreadable,
    moduleDirs,
    pluginDirs: plugins.map((plugin) => plugin.resolve),
    resolutions: diskLookups.resolutions,
    reads: [...diskLookups.reads],
    loaded: [...loaded],
    configured: configuredResolves(configModule),
    verification: undefined as VerificationOutput | undefined,
  }

  if (verify) {
    // Load the files too, as collection did before reading them, and compare.
    // The manifest written is always the one from reading.
    const { discovered, errors } = await collectByLoading({
      imported,
      apiDirs,
      subscriberDirs,
      workflowDirs,
      workflowFiles,
      scheduledWorkflows,
    })
    output.verification = {
      ...compareDiscoveries({
        reading: manifest,
        loading: discovered,
        explained: kept,
      }),
      failedToLoad: errors,
    }
  }

  writeFileSync(outputFile, JSON.stringify(output))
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

type VerificationOutput = ManifestVerification & {
  /** Files that threw when loaded, with the first line of the message */
  failedToLoad: string[]
}

/**
 * The folder of `@medusajs/core-flows`' compiled files, where Medusa's own
 * workflows and the hooks it registers are defined.
 */
function coreFlowsDirs(medusaDist: string): string[] {
  return coreFlowsEntries(medusaDist).map((entry) => path.dirname(entry))
}

function coreFlowsEntries(medusaDist: string): string[] {
  try {
    return [
      createRequire(path.join(medusaDist, "index.js")).resolve(
        "@medusajs/core-flows"
      ),
    ]
  } catch {
    return []
  }
}
