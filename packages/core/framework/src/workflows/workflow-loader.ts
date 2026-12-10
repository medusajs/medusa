import { IWorkflowEngineService, MedusaContainer } from "@medusajs/types"
import {
  getBuildManifest,
  isFileSkipped,
  Modules,
  unregisterDefinedWorkflow,
} from "@medusajs/utils"
import { isWorkflow, MedusaWorkflow } from "@medusajs/workflows-sdk"
import { logger } from "../logger"
import { ResourceLoader } from "../utils/resource-loader"

/**
 * The workflows among a module's exports.
 */
export function collectWorkflows(exports: Record<string, unknown>): unknown[] {
  return [...new Set(Object.values(exports ?? {}).filter(isWorkflow))]
}

/**
 * Makes workflows runnable. Only workflows registered here can be run.
 */
export async function registerWorkflows(
  container: MedusaContainer,
  workflows: unknown[]
) {
  if (!workflows.length) {
    return
  }
  const workflowEngine = container.resolve<IWorkflowEngineService>(
    Modules.WORKFLOW_ENGINE,
    { allowUnregistered: true }
  )
  if (!workflowEngine) {
    logger.warn(
      `The workflow engine module is not registered; ${workflows.length} workflows were not registered.`
    )
    return
  }
  // The legacy workflow engine modules run every workflow defined in the
  // process; only the workflows module registers them.
  if (!workflowEngine.registerWorkflows) {
    return
  }
  await workflowEngine.registerWorkflows(workflows)
}

export class WorkflowLoader extends ResourceLoader {
  protected resourceName = "workflow"
  #workflows: unknown[] = []

  constructor(sourceDir: string | string[], container: MedusaContainer) {
    super(sourceDir, container)
  }

  /**
   * Files that only define workflows aren't imported at boot: the workflow
   * registries load them on first use.
   */
  protected exportsFromBuildManifest(path: string) {
    if (getBuildManifest()?.lazyWorkflowFiles?.includes(path)) {
      return {}
    }
    return
  }

  protected async onFileLoaded(
    path: string,
    fileExports: Record<string, unknown>
  ) {
    // A skipped file (for example behind a disabled feature flag) is imported
    // but its workflows are not registered, and the workflows module cannot
    // find them by id.
    if (isFileSkipped(fileExports)) {
      for (const workflow of collectWorkflows(fileExports)) {
        const workflowId = (workflow as any).getName()
        MedusaWorkflow.unregisterWorkflow(workflowId)
        unregisterDefinedWorkflow(workflowId)
      }
      return
    }

    logger.debug(`Registering workflows from ${path}.`)
    this.#workflows.push(...collectWorkflows(fileExports))
  }

  /**
   * Imports the workflow files, which also attaches hook handlers, then
   * registers every workflow they export in one call.
   */
  async load() {
    // Unlike other loaders, also pick up workflows defined in an
    // `index.[js,ts]` file (e.g. `src/workflows/<name>/index.ts`).
    await super.discoverResources({ allowIndex: true })

    await registerWorkflows(this.container, this.#workflows)
    this.#workflows = []

    this.logger.debug(`Workflows registered.`)
  }
}
