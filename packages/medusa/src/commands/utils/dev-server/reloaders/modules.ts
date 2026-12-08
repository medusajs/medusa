import { container, MedusaAppLoader } from "@medusajs/framework"
import { IModuleService, Logger } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  dynamicImport,
} from "@medusajs/framework/utils"
import { join, relative, sep } from "path"
import { ModuleCacheManager } from "../module-cache-manager"
import { CONFIG, FileChangeAction, getResourceType } from "../types"
import { BaseReloader } from "./base"
import { HMRReloadError } from "../errors"

/**
 * Handles hot reloading of custom modules in the /modules directory
 */
export class ModuleReloader extends BaseReloader {
  #cacheManager: ModuleCacheManager
  #logSource: string
  #logger: Logger
  #rootDirectory: string
  #pendingModules = new Map<
    string,
    { relativePath: string; files: Set<string> }
  >()

  constructor(
    cacheManager: ModuleCacheManager,
    rootDirectory: string,
    logSource: string,
    logger: Logger
  ) {
    super(cacheManager, logSource, logger)
    this.#cacheManager = cacheManager
    this.#logSource = logSource
    this.#logger = logger
    this.#rootDirectory = rootDirectory
  }

  /**
   * Extract module name from file path
   * e.g., "/path/to/project/src/modules/contact-us/service.ts" -> "contact-us"
   */
  private getModuleNameFromPath(filePath: string): string | null {
    // [ "src", "modules", "<name>", ... ]
    const moduleName = relative(this.#rootDirectory, filePath).split(sep)[2]

    return moduleName || null
  }

  /**
   * Get the module directory path
   */
  private getModuleDirectory(moduleName: string): string {
    return join(this.#rootDirectory, "src", "modules", moduleName)
  }

  /**
   * Get module key and service name from config
   */
  private async getModuleInfo(moduleName: string): Promise<{
    moduleKey: string
    serviceName: string
  } | null> {
    try {
      const configModule = container.resolve(
        ContainerRegistrationKeys.CONFIG_MODULE
      )

      if (!configModule?.modules) {
        return null
      }

      // Find the module in config
      for (const [key, config] of Object.entries(configModule.modules)) {
        if (typeof config === "object" && config !== null) {
          const resolvedPath = (config as any).resolve
          if (
            resolvedPath &&
            (resolvedPath.includes(`/modules/${moduleName}`) ||
              resolvedPath === `./modules/${moduleName}`)
          ) {
            // Load the module to get serviceName from joinerConfig
            const moduleDirectory = this.getModuleDirectory(moduleName)
            const moduleIndexPath = join(moduleDirectory, "index.ts")
            const moduleExports = await dynamicImport(moduleIndexPath)
            const moduleService =
              moduleExports.service ?? moduleExports.default?.service

            const joinerConfig =
              typeof moduleService?.prototype?.__joinerConfig === "function"
                ? moduleService.prototype.__joinerConfig()
                : moduleService?.prototype?.__joinerConfig

            if (!joinerConfig?.serviceName) {
              return null
            }

            return {
              moduleKey: key,
              serviceName: joinerConfig.serviceName,
            }
          }
        }
      }

      return null
    } catch (error: any) {
      this.#logger.warn(
        `${this.#logSource} Failed to get module info for "${moduleName}": ${
          error.message
        }`
      )
      return null
    }
  }

  /**
   * Shutdown a module instance by calling its lifecycle hooks
   */
  private async shutdownModule(moduleInstance: any): Promise<void> {
    try {
      if (moduleInstance?.__hooks?.onApplicationPrepareShutdown) {
        await moduleInstance.__hooks.onApplicationPrepareShutdown
          .bind(moduleInstance)()
          .catch(() => {})
      }

      if (moduleInstance?.__hooks?.onApplicationShutdown) {
        await moduleInstance.__hooks.onApplicationShutdown
          .bind(moduleInstance)()
          .catch(() => {})
      }
    } catch (error) {
      this.#logger.warn(
        `${this.#logSource} Error during module shutdown: ${error.message}`
      )
    }
  }

  /**
   * Clear all module files and their parent importers from require cache,
   * returning cleared non-module resource files that should be reloaded.
   */
  private async clearModuleFilesCache(
    moduleDirectory: string,
    changedFiles: Iterable<string>
  ): Promise<string[]> {
    const relativeModuleDirectory = relative(
      this.#rootDirectory,
      moduleDirectory
    )
    const moduleFiles = new Set<string>(changedFiles)
    for (const cachedPath of Object.keys(require.cache)) {
      if (
        !CONFIG.EXCLUDED_PATH_PATTERNS.some((pattern) =>
          cachedPath.includes(pattern)
        ) &&
        cachedPath.includes(relativeModuleDirectory)
      ) {
        moduleFiles.add(cachedPath)
      }
    }

    const clearedImporters = new Set<string>()
    for (const cachedPath of moduleFiles) {
      await this.#cacheManager.clear(
        cachedPath,
        this.#logger,
        async (clearedPath) => {
          if (!clearedPath.includes(relativeModuleDirectory)) {
            clearedImporters.add(clearedPath)
          }
        },
        false
      )
    }

    return Array.from(clearedImporters).filter((file) => {
      const resourceType = getResourceType(file, this.#rootDirectory)
      return resourceType && resourceType !== "module"
    })
  }

  /**
   * Queue a module for reload when one of its files changes. Multiple file
   * changes in the same module within one batch reload the module once.
   */
  async reload(
    action: FileChangeAction,
    absoluteFilePath: string
  ): Promise<void> {
    const moduleName = this.getModuleNameFromPath(absoluteFilePath)
    if (!moduleName) {
      this.#logger.warn(
        `${
          this.#logSource
        } Could not determine module name from path: ${absoluteFilePath}`
      )
      return
    }

    const relativePath = relative(this.#rootDirectory, absoluteFilePath)

    if (action === "unlink") {
      this.#logger.warn(
        `${
          this.#logSource
        } Module file removed: ${relativePath}. Server restart may be required.`
      )
      throw new HMRReloadError(
        `Module file removed: ${relativePath}. Server restart may be required.`
      )
    }

    if (absoluteFilePath.includes("migrations")) {
      this.#logger.warn(
        `${
          this.#logSource
        } Migrations file changed: ${relativePath}. You may need to apply migrations and restart the server.`
      )

      return
    }

    const existing = this.#pendingModules.get(moduleName)
    if (existing) {
      existing.relativePath = relativePath
      existing.files.add(absoluteFilePath)
    } else {
      this.#pendingModules.set(moduleName, {
        relativePath,
        files: new Set([absoluteFilePath]),
      })
    }
  }

  clearPending(): void {
    this.#pendingModules.clear()
  }

  /**
   * Reload each module that had file changes since the last reload, once per
   * module. Returns non-module resource files (routes, workflows, subscribers,
   * jobs) that imported from the reloaded modules and should be reloaded too.
   */
  async reloadModulesIfNeeded(): Promise<string[]> {
    if (!this.#pendingModules.size) {
      return []
    }

    const modulesToReload = Array.from(this.#pendingModules.entries())
    this.#pendingModules.clear()

    const affectedImporters = new Set<string>()
    for (const [moduleName, { relativePath, files }] of modulesToReload) {
      const importers = await this.reloadModule(moduleName, relativePath, files)
      for (const file of importers) {
        affectedImporters.add(file)
      }
    }

    return Array.from(affectedImporters)
  }

  private async reloadModule(
    moduleName: string,
    relativePath: string,
    changedFiles: Set<string>
  ): Promise<string[]> {
    // Get the module information
    const moduleInfo = await this.getModuleInfo(moduleName)
    if (!moduleInfo) {
      this.#logger.warn(
        `${this.#logSource} Could not find module config for: ${moduleName}`
      )
      return []
    }

    const { moduleKey, serviceName } = moduleInfo

    this.#logger.info(
      `${
        this.#logSource
      } Reloading module "${serviceName}" (${moduleName}) due to change in ${relativePath}`
    )

    try {
      // Get the current module instance
      const moduleInstance = container.resolve(serviceName) as any

      if (moduleInstance) {
        // Shutdown the module
        await this.shutdownModule(moduleInstance)
      }

      const moduleDirectory = this.getModuleDirectory(moduleName)
      const affectedImporters = await this.clearModuleFilesCache(
        moduleDirectory,
        changedFiles
      )

      const medusaAppLoader = new MedusaAppLoader()
      const newModuleInstance = (await medusaAppLoader.reloadSingleModule({
        moduleKey,
        serviceName,
      })) as unknown as IModuleService

      if (!newModuleInstance) {
        throw new Error(`Failed to reload module "${moduleKey}"`)
      }

      this.#logger.info(
        `${this.#logSource} Successfully reloaded module "${serviceName}"`
      )

      return affectedImporters
    } catch (error: any) {
      this.#logger.error(
        `${this.#logSource} Failed to reload module "${serviceName}": ${
          error.message
        }`
      )
      throw new HMRReloadError(
        `Failed to reload module "${serviceName}": ${error.message}. Server restart may be required.`
      )
    }
  }
}
