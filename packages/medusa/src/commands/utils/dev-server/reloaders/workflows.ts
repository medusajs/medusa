import { Logger } from "@medusajs/framework/types"
import { ModuleCacheManager } from "../module-cache-manager"
import { ResourceRegistry } from "../resource-registry"
import { DevWorkflowRegistry, ReloadParams, FileChangeAction } from "../types"
import { ResourceEntry, ResourceMap } from "@medusajs/framework/utils"
import { BaseReloader } from "./base"

/**
 * Handles hot reloading of workflow and step files
 */
export class WorkflowReloader extends BaseReloader {
  #rootDirectory: string

  constructor(
    private workflowRegistry: DevWorkflowRegistry,
    cacheManager: ModuleCacheManager,
    private registry: ResourceRegistry,
    private reloadResources: (params: ReloadParams) => Promise<void>,
    logSource: string,
    logger: Logger,
    rootDirectory: string
  ) {
    super(cacheManager, logSource, logger)
    this.#rootDirectory = rootDirectory
  }

  /**
   * Reload a workflow file if necessary
   */
  async reload(
    action: FileChangeAction,
    absoluteFilePath: string,
    keepCache: boolean = false,
    skipRecovery: boolean = false
  ): Promise<void> {
    const requirableWorkflowPaths = new Set<string>()
    const reloaders: Array<() => Promise<void>> = []

    // Unregister resources and collect affected workflows
    await this.unregisterResources(absoluteFilePath, requirableWorkflowPaths)

    if (!keepCache) {
      await this.clearParentChildModulesCache(
        absoluteFilePath,
        reloaders,
        this.reloadResources,
        skipRecovery,
        this.#rootDirectory
      )
    }

    this.clearModuleCache(absoluteFilePath)

    // Reload workflows that were affected
    if (action !== "unlink") {
      await this.reloadWorkflowModules(
        requirableWorkflowPaths,
        absoluteFilePath
      )
    }

    // Execute deferred reloaders one at a time, so they don't overlap
    for (const reloader of reloaders) {
      await reloader()
    }
  }

  /**
   * Unregister workflow and step resources
   */
  private async unregisterResources(
    absoluteFilePath: string,
    affectedWorkflows: Set<string>
  ): Promise<void> {
    const resources = this.registry.getResources(absoluteFilePath)
    if (!resources) {
      return
    }

    for (const [type, resourceList] of resources.entries()) {
      for (const resource of resourceList) {
        if (type === "workflow") {
          await this.workflowRegistry.unregister(resource.id)
        } else if (type === "step") {
          await this.handleStepUnregister(resource, affectedWorkflows)
        }
      }
    }
  }

  /**
   * Handle unregistering a step and find affected workflows
   */
  private async handleStepUnregister(
    stepResource: ResourceEntry,
    affectedWorkflows: Set<string>
  ): Promise<void> {
    const workflowSourcePaths = this.registry.getWorkflowSourcePaths(
      stepResource.id
    )

    if (!workflowSourcePaths) {
      return
    }

    for (const sourcePath of workflowSourcePaths) {
      const workflowResources = this.registry.getResources(sourcePath)
      if (!workflowResources) {
        continue
      }

      await this.unregisterWorkflowsInResource(
        workflowResources,
        affectedWorkflows,
        sourcePath
      )
    }
  }

  /**
   * Unregister workflows found in a resource and track their paths
   */
  private async unregisterWorkflowsInResource(
    workflowResources: ResourceMap,
    affectedWorkflows: Set<string>,
    sourcePath: string
  ): Promise<void> {
    for (const [type, resourceList] of workflowResources.entries()) {
      if (type !== "workflow") {
        continue
      }

      for (const workflow of resourceList) {
        await this.workflowRegistry.unregister(workflow.id)
        affectedWorkflows.add(sourcePath)
      }
    }
  }

  /**
   * Reload workflow modules using require
   */
  private async reloadWorkflowModules(
    workflowPaths: Set<string>,
    mainFilePath: string
  ): Promise<void> {
    for (const workflowPath of workflowPaths) {
      // Its workflows were unregistered: run the file again, even if it was
      // loaded since, to register them again
      this.clearModuleCache(workflowPath)
      await this.workflowRegistry.register(require(workflowPath))
    }
    await this.workflowRegistry.register(require(mainFilePath))
  }
}
