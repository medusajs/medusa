import {
  collectWorkflows,
  registerWorkflows,
} from "@medusajs/framework/workflows"
import { MedusaContainer } from "@medusajs/framework/types"
import { getBuildManifest, Modules } from "@medusajs/framework/utils"

/**
 * Registers every workflow core-flows exports with the workflows module, so
 * it can be run. When the build manifest records the core workflows, they are
 * not imported here: the module loads and registers each one on first use.
 * The legacy workflow engines need no registration.
 */
export async function registerCoreWorkflows(container: MedusaContainer) {
  const engine = container.resolve<any>(Modules.WORKFLOW_ENGINE, {
    allowUnregistered: true,
  })
  if (typeof engine?.registerWorkflows !== "function") {
    return
  }
  if (await coreWorkflowsInBuildManifest()) {
    return
  }
  const coreFlows = await import("@medusajs/core-flows")
  await registerWorkflows(container, collectWorkflows(coreFlows))
}

/**
 * The build reads core-flows with the app's workflows. A manifest built
 * without reading them (no TypeScript compiler at build time) doesn't record
 * the defaults workflow.
 */
async function coreWorkflowsInBuildManifest(): Promise<boolean> {
  const workflows = getBuildManifest()?.workflows
  if (!workflows) {
    return false
  }
  const { createDefaultsWorkflow } =
    await import("@medusajs/core-flows/defaults")
  return createDefaultsWorkflow.getName() in workflows
}
