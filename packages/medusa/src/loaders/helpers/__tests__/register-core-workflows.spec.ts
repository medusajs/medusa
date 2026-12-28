import { setBuildManifest } from "@medusajs/framework/utils"
import { registerCoreWorkflows } from "../register-core-workflows"

const registerWorkflows = jest.fn()
const coreFlowsRootEvaluated = jest.fn()

jest.mock("@medusajs/framework/workflows", () => ({
  collectWorkflows: (exports: Record<string, unknown>) =>
    Object.values(exports),
  registerWorkflows: (...args: unknown[]) => registerWorkflows(...args),
}))

jest.mock("@medusajs/core-flows", () => {
  coreFlowsRootEvaluated()
  return { someWorkflow: { id: "some-workflow" } }
})

jest.mock("@medusajs/core-flows/defaults", () => ({
  createDefaultsWorkflow: { getName: () => "create-defaults" },
}))

const containerWith = (engine: unknown) => ({ resolve: () => engine }) as any

describe("registerCoreWorkflows", () => {
  const container = containerWith({ registerWorkflows: jest.fn() })

  afterEach(() => {
    setBuildManifest(undefined)
    jest.clearAllMocks()
  })

  it("imports and registers every core workflow without a build manifest", async () => {
    await registerCoreWorkflows(container)

    expect(coreFlowsRootEvaluated).toHaveBeenCalledTimes(1)
    expect(registerWorkflows).toHaveBeenCalledWith(
      container,
      expect.arrayContaining([{ id: "some-workflow" }])
    )
  })

  it("leaves the core workflows to load on first use when the manifest records them", async () => {
    setBuildManifest({
      workflows: { "create-defaults": "/core-flows/create-defaults.js" },
    })

    await registerCoreWorkflows(container)

    expect(coreFlowsRootEvaluated).not.toHaveBeenCalled()
    expect(registerWorkflows).not.toHaveBeenCalled()
  })

  it("registers the core workflows when the manifest doesn't record them", async () => {
    setBuildManifest({ workflows: {} })

    await registerCoreWorkflows(container)

    expect(registerWorkflows).toHaveBeenCalledTimes(1)
  })

  it("neither imports nor registers the core workflows for a legacy engine", async () => {
    await registerCoreWorkflows(containerWith({}))

    expect(coreFlowsRootEvaluated).not.toHaveBeenCalled()
    expect(registerWorkflows).not.toHaveBeenCalled()
  })
})
