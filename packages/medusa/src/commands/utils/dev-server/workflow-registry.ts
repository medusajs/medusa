import { container } from "@medusajs/framework"
import { WorkflowManager } from "@medusajs/framework/orchestration"
import { IWorkflowEngineService } from "@medusajs/framework/types"
import { Modules, unregisterDefinedWorkflow } from "@medusajs/framework/utils"
import {
  collectWorkflows,
  registerWorkflows,
} from "@medusajs/framework/workflows"
import { DevWorkflowRegistry } from "./types"

export const devWorkflowRegistry: DevWorkflowRegistry = {
  async unregister(id) {
    // The first definition of an id is kept, so the reloaded file must be
    // able to define it again
    unregisterDefinedWorkflow(id)
    // The legacy SDK throws when an id is defined again with other steps.
    WorkflowManager.unregister(id)
    await container
      .resolve<IWorkflowEngineService>(Modules.WORKFLOW_ENGINE, {
        allowUnregistered: true,
      })
      ?.unregisterWorkflows?.([id])
  },
  async register(fileExports) {
    await registerWorkflows(container, collectWorkflows(fileExports))
  },
}
