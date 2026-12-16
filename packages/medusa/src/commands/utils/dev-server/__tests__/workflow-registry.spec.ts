const mockUnregisterWorkflows = jest.fn()
const mockRegisterWorkflows = jest.fn()

jest.mock("@medusajs/framework", () => ({
  container: {
    resolve: jest.fn(() => ({ unregisterWorkflows: mockUnregisterWorkflows })),
  },
}))

jest.mock("@medusajs/framework/workflows", () => ({
  collectWorkflows: (exports: Record<string, unknown>) =>
    Object.values(exports),
  registerWorkflows: (...args: unknown[]) => mockRegisterWorkflows(...args),
}))

import {
  getDefinedWorkflow,
  registerDefinedWorkflow,
  unregisterDefinedWorkflow,
} from "@medusajs/framework/utils"
import { devWorkflowRegistry } from "../workflow-registry"

describe("devWorkflowRegistry", () => {
  afterEach(() => {
    unregisterDefinedWorkflow("hmr-spec-workflow")
  })

  it("lets a reloaded file define its workflow again", async () => {
    const before = {}
    const after = {}
    registerDefinedWorkflow("hmr-spec-workflow", before, { scheduled: false })

    await devWorkflowRegistry.unregister("hmr-spec-workflow")
    registerDefinedWorkflow("hmr-spec-workflow", after, { scheduled: false })

    expect(mockUnregisterWorkflows).toHaveBeenCalledWith(["hmr-spec-workflow"])
    expect(getDefinedWorkflow("hmr-spec-workflow")).toBe(after)
  })
})
