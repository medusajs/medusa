import { container, MedusaAppLoader } from "@medusajs/framework"
import { asValue } from "@medusajs/framework/awilix"
import { configLoader } from "@medusajs/framework/config"
import { pgConnectionLoader } from "@medusajs/framework/database"
import { featureFlagsLoader } from "@medusajs/framework/feature-flags"
import { expressLoader } from "@medusajs/framework/http"
import { JobLoader } from "@medusajs/framework/jobs"
import { LinkLoader } from "@medusajs/framework/links"
import { logger as defaultLogger } from "@medusajs/framework/logger"
import { SubscriberLoader } from "@medusajs/framework/subscribers"
import {
  ConfigModule,
  LoadedModule,
  MedusaContainer,
  PluginDetails,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  getBuildManifest,
  getResolvedPlugins,
  GraphQLSchema,
  mergePluginModules,
  promiseAll,
  setDeferredLoadLogger,
  validateModuleName,
} from "@medusajs/framework/utils"
import { WorkflowLoader } from "@medusajs/framework/workflows"
import { Express, NextFunction, Request, Response } from "express"
import { randomUUID } from "crypto"
import { join } from "path"
import requestIp from "request-ip"
import adminLoader from "./admin"
import apiLoader from "./api"
import { loadSearchIndexes } from "./search"
import { registerCoreWorkflows } from "./helpers/register-core-workflows"

type Options = {
  directory: string
  expressApp: Express
  skipLoadingEntryPoints?: boolean
}

const isWorkerMode = (configModule) => {
  return configModule.projectConfig.workerMode === "worker"
}

const shouldLoadBackgroundProcessors = (configModule) => {
  return (
    configModule.projectConfig.workerMode === "worker" ||
    configModule.projectConfig.workerMode === "shared"
  )
}

async function subscribersLoader(
  plugins: PluginDetails[],
  container: MedusaContainer
) {
  const pluginSubscribersSourcePaths = [
    /**
     * Load subscribers from the medusa/medusa package. Remove once the medusa core is converted to a plugin
     */
    join(__dirname, "../subscribers"),
  ].concat(plugins.map((plugin) => join(plugin.resolve, "subscribers")))

  const subscriberLoader = new SubscriberLoader(
    pluginSubscribersSourcePaths,
    undefined,
    container
  )
  await subscriberLoader.load()
}

async function jobsLoader(
  plugins: PluginDetails[],
  container: MedusaContainer
) {
  const pluginJobSourcePaths = [
    /**
     * Load jobs from the medusa/medusa package. Remove once the medusa core is converted to a plugin
     */
    join(__dirname, "../jobs"),
  ].concat(plugins.map((plugin) => join(plugin.resolve, "jobs")))

  const jobLoader = new JobLoader(pluginJobSourcePaths, container)
  await jobLoader.load()
}

async function loadEntrypoints(
  plugins: PluginDetails[],
  container: MedusaContainer,
  expressApp: Express,
  rootDirectory: string
) {
  const configModule: ConfigModule = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )

  if (isWorkerMode(configModule)) {
    return async () => {}
  }

  /**
   * The scope and the ip address must be fetched before we execute any other
   * middleware
   */
  expressApp.use((req: Request, res: Response, next: NextFunction) => {
    req.scope = container.createScope() as MedusaContainer
    req.requestId = (req.headers["x-request-id"] as string) ?? randomUUID()
    next()
  })

  // Add additional information to context of request
  expressApp.use((req: Request, res: Response, next: NextFunction) => {
    const ipAddress = requestIp.getClientIp(req) as string
    ;(req as any).request_context = {
      ip_address: ipAddress,
    }
    next()
  })

  // Must finish before the API loader mounts its router, so routes run after the session middleware
  const { shutdown } = await expressLoader({
    app: expressApp,
    container,
  })

  await promiseAll([
    adminLoader({ app: expressApp, configModule, rootDirectory, plugins }),
    apiLoader({
      container,
      plugins,
      app: expressApp,
    }),
  ])

  return shutdown
}

export async function initializeContainer(
  rootDirectory: string,
  options?: {
    skipDbConnection?: boolean
    throwOnValidationError?: boolean
  }
): Promise<MedusaContainer> {
  await featureFlagsLoader(rootDirectory)
  const configDir = await configLoader(rootDirectory, "medusa-config", {
    throwOnValidationError: options?.throwOnValidationError,
  })
  await featureFlagsLoader(join(__dirname, ".."))

  const customLogger = configDir.logger ?? defaultLogger
  container.register({
    [ContainerRegistrationKeys.LOGGER]: asValue(customLogger),
    [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(null),
  })

  if (!options?.skipDbConnection) {
    await pgConnectionLoader()
  }

  return container
}

export default async ({
  directory: rootDirectory,
  expressApp,
  skipLoadingEntryPoints = false,
}: Options): Promise<{
  container: MedusaContainer
  app: Express
  modules: Record<string, LoadedModule | LoadedModule[]>
  shutdown: () => Promise<void>
  gqlSchema?: GraphQLSchema
}> => {
  const container = await initializeContainer(rootDirectory)
  const configModule = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  // Failures to load what a build manifest deferred to first use surface long
  // after boot: report them through the app's logger
  if (getBuildManifest()) {
    setDeferredLoadLogger(logger)
  }

  const plugins = await getResolvedPlugins(rootDirectory, configModule, true)
  mergePluginModules(configModule, plugins, rootDirectory)

  Object.keys(configModule.modules ?? {}).forEach((key) => {
    validateModuleName(key)
  })

  const linksSourcePaths = plugins.map((plugin) =>
    join(plugin.resolve, "links")
  )
  await new LinkLoader(linksSourcePaths, logger).load()

  // Before the app boots: the Search Module resolves the definitions when it is
  // constructed, and the seed on application start only fills indexes it knows
  // about. A no-op unless the module is registered.
  await loadSearchIndexes({ plugins, configModule, logger })

  const {
    onApplicationStart,
    onApplicationShutdown,
    onApplicationPrepareShutdown,
    modules,
    gqlSchema,
  } = await new MedusaAppLoader().load()

  await registerCoreWorkflows(container)

  const workflowsSourcePaths = plugins.map((p) => join(p.resolve, "workflows"))
  const workflowLoader = new WorkflowLoader(workflowsSourcePaths, container)
  await workflowLoader.load()

  // Subscribers should be loaded no matter the worker mode, simply they will never handle anything
  // since worker/shared instances only will have a running worker to process events.
  await subscribersLoader(plugins, container)

  if (shouldLoadBackgroundProcessors(configModule)) {
    await jobsLoader(plugins, container)
  }

  const entrypointsShutdown = skipLoadingEntryPoints
    ? () => {}
    : await loadEntrypoints(plugins, container, expressApp, rootDirectory)

  // With a build manifest, import only the defaults workflow: the package root
  // evaluates every workflow in core-flows, which isn't needed to boot. Without
  // one, keep the root import: worker processes rely on it to register the core
  // workflows when the app is unbundled.
  const { createDefaultsWorkflow } = getBuildManifest()
    ? await import("@medusajs/core-flows/defaults")
    : await import("@medusajs/core-flows")
  await createDefaultsWorkflow(container).run()
  await onApplicationStart()

  const shutdown = async () => {
    const pgConnection = container.resolve(
      ContainerRegistrationKeys.PG_CONNECTION
    )

    await onApplicationPrepareShutdown()
    await onApplicationShutdown()

    await promiseAll([
      container.dispose(),
      // @ts-expect-error "Do we want to call `client.destroy` "
      pgConnection?.context?.destroy(),
      entrypointsShutdown(),
    ])
  }

  return {
    container,
    app: expressApp,
    shutdown,
    modules,
    gqlSchema,
  }
}
