import { ApiLoader } from "@medusajs/framework"
import { Logger } from "@medusajs/framework/types"
import { HMRReloadError } from "../errors"
import { ModuleCacheManager } from "../module-cache-manager"
import { FileChangeAction } from "../types"
import { BaseReloader } from "./base"

/**
 * Handles hot reloading of API resources (routes, middlewares, validators, etc.)
 */
export class RouteReloader extends BaseReloader {
  #cacheManager: ModuleCacheManager
  #logSource: string
  #logger: Logger
  #pendingChanges = new Map<string, FileChangeAction>()

  constructor(
    private apiLoader: ApiLoader | undefined,
    cacheManager: ModuleCacheManager,
    logSource: string,
    logger: Logger
  ) {
    super(cacheManager, logSource, logger)
    this.#cacheManager = cacheManager
    this.#logSource = logSource
    this.#logger = logger
  }

  /**
   * Clears a changed API file and its importers from the cache, queueing them
   * for `reloadApiIfNeeded`. The API itself is reloaded once after all files
   * in a batch have been handled.
   */
  async reload(
    action: FileChangeAction,
    absoluteFilePath: string
  ): Promise<void> {
    this.#logger.info(
      `${this.#logSource} API change detected: ${absoluteFilePath}`
    )

    if (action === "unlink") {
      this.#cacheManager.removeBrokenModule(absoluteFilePath)
    }

    this.#pendingChanges.set(absoluteFilePath, action)

    await this.#cacheManager.clear(
      absoluteFilePath,
      this.#logger,
      async (modulePath) => {
        if (!this.#pendingChanges.has(modulePath)) {
          this.#pendingChanges.set(modulePath, "change")
        }
      },
      false // Don't track as broken since we're intentionally reloading
    )
  }

  clearPending(): void {
    this.#pendingChanges.clear()
  }

  /**
   * Reload affected API resources if any API file changed since the last reload.
   * Uses `ApiLoader.reloadFiles` for incremental / in-place updates when
   * available, falling back to a full reload otherwise.
   */
  async reloadApiIfNeeded(): Promise<void> {
    if (!this.#pendingChanges.size) {
      return
    }

    const changes = Array.from(this.#pendingChanges, ([file, action]) => ({
      action,
      file,
    }))
    this.#pendingChanges.clear()

    if (!this.apiLoader) {
      throw new HMRReloadError(
        "ApiLoader not available - cannot reload API. Server restart may be required."
      )
    }

    try {
      if (typeof this.apiLoader.reloadFiles === "function") {
        await this.apiLoader.reloadFiles(changes)
      } else {
        this.apiLoader.clearAllResources()
        await this.apiLoader.load()
      }
    } catch (error) {
      if (!HMRReloadError.isHMRReloadError(error)) {
        for (const { action, file } of changes) {
          if (action !== "unlink") {
            this.#cacheManager.addBrokenModule(file)
          }
        }
      }
      throw error
    }
    this.#logger.info(`${this.#logSource} API resources reloaded successfully`)
  }
}
