import { LocalWorkflow } from "@medusajs/orchestration"
import { LoadedModule, MedusaContainer } from "@medusajs/types"
import {
  loadDeferredFilesOnce,
  loadWorkflowFromManifest,
} from "@medusajs/utils"
import { ExportedWorkflow } from "./helper"

class MedusaWorkflow {
  static workflows: Record<
    string,
    (
      container?: LoadedModule[] | MedusaContainer
    ) => Omit<
      LocalWorkflow,
      "run" | "registerStepSuccess" | "registerStepFailure" | "cancel"
    > &
      ExportedWorkflow
  > = {}

  static registerWorkflow(workflowId, exportedWorkflow) {
    if (workflowId in MedusaWorkflow.workflows) {
      return
    }

    MedusaWorkflow.workflows[workflowId] = exportedWorkflow
  }

  static unregisterWorkflow(workflowId) {
    delete MedusaWorkflow.workflows[workflowId]
  }

  static getWorkflow(workflowId): ExportedWorkflow {
    // Workflows listed in the build manifest are loaded on first use. This is
    // only called to use a workflow (the engines), never while defining one,
    // so an id still missing loads the deferred files before giving up.
    if (!(workflowId in MedusaWorkflow.workflows)) {
      loadWorkflowFromManifest(workflowId)
      if (!(workflowId in MedusaWorkflow.workflows)) {
        loadDeferredFilesOnce(workflowId)
      }
    }
    return MedusaWorkflow.workflows[workflowId] as unknown as ExportedWorkflow
  }
}

global.MedusaWorkflow ??= MedusaWorkflow
const GlobalMedusaWorkflow = global.MedusaWorkflow

export { GlobalMedusaWorkflow as MedusaWorkflow }
