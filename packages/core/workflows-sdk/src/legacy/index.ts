import { LoadedModule, MedusaContainer } from "@medusajs/types"
import { Modules, OrchestrationUtils } from "@medusajs/utils"
import { toContainer } from "../helper/runner"

export * from "./composer"
export * from "./helper"
export * from "./medusa-workflow"

/**
 * The legacy SDK, kept to run workflows on the workflow engine modules that
 * came before `@medusajs/medusa/workflows`. Every workflow is composed for
 * both; a run takes the legacy path unless the engine registered in its
 * container is the workflows module.
 */

/**
 * Whether a legacy workflow is being composed. The public composer functions
 * then compose for the legacy SDK.
 */
export function isComposingLegacyWorkflow(): boolean {
  return !!global[OrchestrationUtils.SymbolMedusaWorkflowComposerContext]
}

/**
 * Runs `fn` with no legacy workflow being composed, so that composing a
 * workflow inside a legacy composer function records it for the new SDK.
 */
export function outsideLegacyComposer<T>(fn: () => T): T {
  const context = global[OrchestrationUtils.SymbolMedusaWorkflowComposerContext]
  const condition =
    global[OrchestrationUtils.SymbolMedusaWorkflowComposerCondition]
  delete global[OrchestrationUtils.SymbolMedusaWorkflowComposerContext]
  delete global[OrchestrationUtils.SymbolMedusaWorkflowComposerCondition]
  try {
    return fn()
  } finally {
    if (context) {
      global[OrchestrationUtils.SymbolMedusaWorkflowComposerContext] = context
    }
    if (condition) {
      global[OrchestrationUtils.SymbolMedusaWorkflowComposerCondition] =
        condition
    }
  }
}

/**
 * Whether runs with this container go through the legacy SDK: they do unless
 * its workflow engine is the workflows module, the only one that registers
 * workflows.
 */
export function usesLegacyWorkflowEngine(
  container?: LoadedModule[] | MedusaContainer
): boolean {
  const engine = toContainer(container).resolve<any>(Modules.WORKFLOW_ENGINE, {
    allowUnregistered: true,
  })
  return typeof engine?.registerWorkflows !== "function"
}
