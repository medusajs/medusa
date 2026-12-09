import { defineFileConfig } from "@medusajs/utils"
import {
  createStep,
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/workflows-sdk"

defineFileConfig({ isDisabled: () => true })

export const disabledWorkflowId = "disabled-file-workflow"

const step = createStep("disabled-file-step", () => {
  return {} as any
})

export const disabledWorkflow = createWorkflow(disabledWorkflowId, () => {
  step()
  return new WorkflowResponse(void 0)
})
