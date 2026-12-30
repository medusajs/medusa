import { container } from "@medusajs/framework"
import { logger } from "@medusajs/framework/logger"
import path from "path"
import { ModuleCacheManager } from "./module-cache-manager"
import { RecoveryService } from "./recovery-service"
import { RouteReloader } from "./reloaders/routes"
import { SubscriberReloader } from "./reloaders/subscribers"
import { WorkflowReloader } from "./reloaders/workflows"
import { ResourceRegistry } from "./resource-registry"
import { devWorkflowRegistry as workflowRegistry } from "./workflow-registry"
import {
  DevServerGlobals,
  FileChangeAction,
  getResourceType,
  ReloadParams,
} from "./types"
import { JobReloader } from "./reloaders/jobs"
import { ModuleReloader } from "./reloaders/modules"
import { HMRReloadError } from "./errors"
import { hmrStatusTracker } from "./hmr-status"

export { hmrStatusTracker, HmrStatusTracker } from "./hmr-status"

let sharedCacheManager!: ModuleCacheManager

const sharedRegistry = new ResourceRegistry()

const reloaders = {} as {
  routesReloader: RouteReloader
  subscribersReloader?: SubscriberReloader
  workflowsReloader: WorkflowReloader
  jobsReloader?: JobReloader
  modulesReloader?: ModuleReloader
}

function initializeReloaders(logSource: string, rootDirectory: string) {
  sharedCacheManager ??= new ModuleCacheManager(logSource)

  const globals = global as unknown as DevServerGlobals

  if (!reloaders.routesReloader) {
    const routeReloader = new RouteReloader(
      globals.__MEDUSA_HMR_API_LOADER__,
      sharedCacheManager,
      logSource,
      logger
    )
    reloaders.routesReloader = routeReloader
  }

  if (!reloaders.subscribersReloader) {
    const subscriberReloader = new SubscriberReloader(
      container,
      sharedCacheManager,
      sharedRegistry,
      logSource,
      logger
    )
    reloaders.subscribersReloader = subscriberReloader
  }

  if (!reloaders.workflowsReloader) {
    const workflowReloader = new WorkflowReloader(
      workflowRegistry,
      sharedCacheManager,
      sharedRegistry,
      reloadResources,
      logSource,
      logger,
      rootDirectory
    )
    reloaders.workflowsReloader = workflowReloader
  }

  if (!reloaders.jobsReloader) {
    const jobReloader = new JobReloader(
      workflowRegistry,
      sharedCacheManager,
      container,
      sharedRegistry,
      logSource,
      logger
    )
    reloaders.jobsReloader = jobReloader
  }

  if (!reloaders.modulesReloader) {
    const moduleReloader = new ModuleReloader(
      sharedCacheManager,
      rootDirectory,
      logSource,
      logger
    )
    reloaders.modulesReloader = moduleReloader
  }
}

const unmanagedFiles = ["medusa-config", ".env"]

/**
 * Reloads the changed files of one batch of changes, one at a time, then
 * finishes the reload once: so however many files changed, broken modules
 * are recovered once and the API is reloaded at most once.
 */
export async function reloadChangedFiles({
  changes,
  logSource,
  logger,
  rootDirectory,
}: Pick<ReloadParams, "logSource" | "logger" | "rootDirectory"> & {
  changes: { action: FileChangeAction; file: string }[]
}): Promise<void> {
  let firstError: unknown

  try {
    for (const { action, file } of changes) {
      if (action === "unlink") {
        sharedCacheManager?.removeBrokenModule(file)
      }

      try {
        await reloadFile({
          logSource,
          action,
          absoluteFilePath: file,
          logger,
          rootDirectory,
        })
      } catch (error) {
        if (HMRReloadError.isHMRReloadError(error)) {
          throw error
        }
        if (action !== "unlink" && getResourceType(file, rootDirectory)) {
          sharedCacheManager?.addBrokenModule(file)
        }
        firstError ??= error
      }
    }

    try {
      await finishReload({ logSource, logger, rootDirectory })
    } catch (error) {
      if (HMRReloadError.isHMRReloadError(error)) {
        throw error
      }
      firstError ??= error
    }
  } catch (error) {
    reloaders.routesReloader?.clearPending()
    reloaders.modulesReloader?.clearPending()
    throw error
  }

  if (firstError) {
    throw firstError
  }
}

/**
 * Reloads one changed file, and finishes the reload unless it's a nested
 * call (`skipRecovery`), such as one reloading a file's importers, or
 * recovery's
 */
export async function reloadResources(params: ReloadParams): Promise<void> {
  await reloadFile(params)

  if (!params.skipRecovery) {
    await finishReload(params)
  }
}

/**
 * Reloads the resources (routes, subscribers, workflows, jobs and modules)
 * that a changed file is, or that import it
 */
async function reloadFile({
  logSource,
  action,
  absoluteFilePath,
  keepCache,
  logger,
  skipRecovery = false,
  rootDirectory,
}: ReloadParams): Promise<void> {
  if (unmanagedFiles.some((file) => absoluteFilePath.includes(file))) {
    throw new HMRReloadError(
      `File ${absoluteFilePath} is not managed by the dev server HMR. Server restart may be required.`
    )
  }

  initializeReloaders(logSource, rootDirectory)

  switch (getResourceType(absoluteFilePath, rootDirectory)) {
    case "module":
      await reloaders.modulesReloader?.reload(action, absoluteFilePath)
      break
    case "workflow":
      await reloaders.workflowsReloader.reload(
        action,
        absoluteFilePath,
        keepCache,
        skipRecovery
      )
      break
    case "route":
      await reloaders.routesReloader.reload(action, absoluteFilePath)
      break
    case "subscriber":
      await reloaders.subscribersReloader?.reload(action, absoluteFilePath)
      break
    case "job":
      await reloaders.jobsReloader?.reload(action, absoluteFilePath)
      break
    default:
      // A nested call gets files its caller already cleared
      if (!skipRecovery) {
        await reloadImporters({
          logSource,
          absoluteFilePath,
          logger,
          rootDirectory,
        })
      }
  }
}

/**
 * Reloads affected modules once, recovers broken modules, and reloads the API
 * if a reloaded file needs it
 */
async function finishReload({
  logSource,
  logger,
  rootDirectory,
}: Pick<ReloadParams, "logSource" | "logger" | "rootDirectory">) {
  const affectedModuleImporters =
    (await reloaders.modulesReloader?.reloadModulesIfNeeded()) ?? []

  for (const file of affectedModuleImporters) {
    await reloadResources({
      logSource,
      action: "change",
      absoluteFilePath: file,
      keepCache: true,
      logger,
      skipRecovery: true,
      rootDirectory,
    })
  }

  const recoveryService = new RecoveryService(
    sharedCacheManager,
    reloadResources,
    logSource,
    logger,
    rootDirectory
  )

  await recoveryService.recoverBrokenModules()

  // Once, however many API files the changes affected
  await reloaders.routesReloader.reloadApiIfNeeded()
}

/**
 * Reloads a file that isn't a route, workflow, subscriber, job or module file
 * itself, such as a helper in `src/lib`, by reloading the files of those kinds
 * that import it, directly or not.
 *
 * Throws, so the server restarts, when the file was loaded but none of those
 * files import it: then something the dev server doesn't reload loaded it,
 * such as a module link, and would keep running its old code.
 */
async function reloadImporters({
  logSource,
  absoluteFilePath,
  logger,
  rootDirectory,
}: Pick<
  ReloadParams,
  "logSource" | "absoluteFilePath" | "logger" | "rootDirectory"
>): Promise<void> {
  // Nothing loaded the file, so no code is running from it
  if (!sharedCacheManager.isCached(absoluteFilePath)) {
    const relativePath = path.relative(rootDirectory, absoluteFilePath)
    const warning = `${relativePath} is not imported by any loaded module — skipped`
    hmrStatusTracker.addWarning(warning)
    logger.debug(`${logSource} ${warning}`)
    return
  }

  const clearedFiles: string[] = []
  await sharedCacheManager.clear(
    absoluteFilePath,
    logger,
    async (modulePath) => {
      clearedFiles.push(modulePath)
    },
    false
  )

  const resourceFiles = clearedFiles.filter((file) =>
    getResourceType(file, rootDirectory)
  )

  if (!resourceFiles.length) {
    throw new HMRReloadError(
      `${path.relative(
        rootDirectory,
        absoluteFilePath
      )} isn't used by any route, workflow, subscriber, job or module file. Server restart may be required.`
    )
  }

  let firstError: unknown
  for (const file of resourceFiles) {
    try {
      await reloadResources({
        logSource,
        action: "change",
        absoluteFilePath: file,
        keepCache: true,
        logger,
        skipRecovery: true,
        rootDirectory,
      })
    } catch (error) {
      if (HMRReloadError.isHMRReloadError(error)) {
        throw error
      }
      sharedCacheManager.addBrokenModule(file)
      firstError ??= error
    }
  }

  if (firstError) {
    throw firstError
  }
}
