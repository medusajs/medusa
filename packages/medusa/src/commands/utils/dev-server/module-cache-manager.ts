import { Logger } from "@medusajs/framework/types"
import path from "path"
import { CONFIG } from "./types"

/**
 * Manages Node.js require cache operations and tracks broken modules
 */
export class ModuleCacheManager {
  constructor(private readonly logSource: string) {}

  private brokenModules: Set<string> = new Set()

  /**
   * Check if a module path should be excluded from cache operations
   */
  private shouldExcludePath(modulePath: string): boolean {
    for (let i = 0; i < CONFIG.EXCLUDED_PATH_PATTERNS.length; i++) {
      if (modulePath.includes(CONFIG.EXCLUDED_PATH_PATTERNS[i])) {
        return true
      }
    }
    return false
  }

  /**
   * Build a reverse dependency map (childId -> parentIds) in a single pass
   * over `require.cache`, skipping excluded paths such as `node_modules`.
   */
  private buildParentMap(): Map<string, string[]> {
    const parentMap = new Map<string, string[]>()

    for (const modulePath in require.cache) {
      if (this.shouldExcludePath(modulePath)) {
        continue
      }

      const children = require.cache[modulePath]?.children
      if (!children?.length) {
        continue
      }

      for (let i = 0; i < children.length; i++) {
        const childId = children[i].id
        let parents = parentMap.get(childId)
        if (!parents) {
          parents = []
          parentMap.set(childId, parents)
        }
        parents.push(modulePath)
      }
    }

    return parentMap
  }

  /**
   * Clear cache for parent modules (importers) recursively
   */
  private async clearParentModules(
    targetPath: string,
    parentMap: Map<string, string[]>,
    visitedModules: Set<string>,
    logger?: Logger,
    onClear?: (path: string) => Promise<void>,
    trackBroken: boolean = true
  ): Promise<void> {
    const parentsToCheck = parentMap.get(targetPath)
    if (!parentsToCheck) {
      return
    }

    for (const modulePath of parentsToCheck) {
      if (visitedModules.has(modulePath)) {
        continue
      }

      visitedModules.add(modulePath)

      // Recursively clear parents first
      await this.clearParentModules(
        modulePath,
        parentMap,
        visitedModules,
        logger,
        onClear,
        trackBroken
      )

      // Track as potentially broken before deletion
      if (trackBroken) {
        this.brokenModules.add(modulePath)
      }

      delete require.cache[modulePath]

      if (onClear) {
        await onClear(modulePath)
      }

      this.logCacheClear(modulePath, logger, "Cleared parent cache")
    }
  }

  /**
   * Log cache clearing operation
   */
  private logCacheClear(
    modulePath: string,
    logger: Logger | undefined,
    message: string
  ): void {
    if (logger) {
      const relativePath = path.relative(process.cwd(), modulePath)
      logger.debug(`${this.logSource} ${message}: ${relativePath}`)
    }
  }

  /**
   * Clear require cache for a file and all modules that import it (parents).
   * Unchanged dependencies imported by the file (descendants) stay cached.
   */
  async clear(
    filePath: string,
    logger?: Logger,
    onClear?: (modulePath: string) => Promise<void>,
    trackBroken: boolean = true
  ): Promise<number> {
    const absolutePath = path.resolve(filePath)
    const visitedModules = new Set<string>()
    const parentMap = this.buildParentMap()

    // Clear parents (importers) first, then the target file itself
    await this.clearParentModules(
      absolutePath,
      parentMap,
      visitedModules,
      logger,
      onClear,
      trackBroken
    )

    if (
      !this.shouldExcludePath(absolutePath) &&
      !visitedModules.has(absolutePath) &&
      require.cache[absolutePath]
    ) {
      visitedModules.add(absolutePath)
      delete require.cache[absolutePath]

      if (onClear) {
        await onClear(absolutePath)
      }

      this.logCacheClear(absolutePath, logger, "Cleared cache")
    }

    if (logger) {
      const relativePath = path.relative(process.cwd(), filePath)
      logger.info(
        `${this.logSource} Cleared ${visitedModules.size} module(s) from cache for ${relativePath}`
      )
    }

    return visitedModules.size
  }

  /**
   * Mark a module as broken so RecoveryService retries it on the next reload
   */
  addBrokenModule(modulePath: string): void {
    this.brokenModules.add(modulePath)
  }

  /**
   * Remove a module from the broken modules set
   */
  removeBrokenModule(modulePath: string): void {
    this.brokenModules.delete(modulePath)
  }

  /**
   * Get all broken module paths
   */
  getBrokenModules(): string[] {
    return Array.from(this.brokenModules)
  }

  /**
   * Get the count of broken modules
   */
  getBrokenModuleCount(): number {
    return this.brokenModules.size
  }

  /**
   * Whether a module is in the require cache, that is, whether it was loaded
   */
  isCached(modulePath: string): boolean {
    return !!require.cache[modulePath]
  }

  /**
   * Clear a specific module from require cache
   */
  clearSingleModule(modulePath: string): void {
    delete require.cache[modulePath]
  }
}
