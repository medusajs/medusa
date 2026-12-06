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
  #apiReloadNeeded = false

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
   * Clears a changed API file from the cache. The API itself is reloaded once
   * all the files a change affects are handled, by `reloadApiIfNeeded`, so a
   * change that affects several API files reloads it once.
   */
  async reload(
    _action: FileChangeAction,
    absoluteFilePath: string
  ): Promise<void> {
    this.#logger.info(
      `${this.#logSource} API change detected: ${absoluteFilePath}`
    )

    await this.#cacheManager.clear(
      absoluteFilePath,
      this.#logger,
      undefined,
      false // Don't track as broken since we're intentionally reloading
    )

    this.#apiReloadNeeded = true
  }

  /**
   * Reload ALL API resources if an API file changed since the last reload.
   * This clears all Express routes/middleware and reloads everything from scratch
   */
  async reloadApiIfNeeded(): Promise<void> {
    if (!this.#apiReloadNeeded) {
      return
    }

    this.#apiReloadNeeded = false

    if (!this.apiLoader) {
      throw new HMRReloadError(
        "ApiLoader not available - cannot reload API. Server restart may be required."
      )
    }

    this.apiLoader.clearAllResources()

    await this.apiLoader.load()
    this.#logger.info(`${this.#logSource} API resources reloaded successfully`)
  }
}
