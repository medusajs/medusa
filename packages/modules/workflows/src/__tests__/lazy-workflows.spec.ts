import {
  createMedusaContainer,
  setBuildManifest,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createEngine, MemoryStore } from "@medusajs/workflow-engine"
import { WorkflowsModuleService } from "../services"

const service = (store: MemoryStore) => {
  const engine = createEngine({ store, autoBoot: false })
  const module = new WorkflowsModuleService({
    workflowEngine: engine,
    sharedContainer: createMedusaContainer(),
    logger: { error: () => {}, warn: () => {} } as any,
  })
  return { engine, module }
}

describe("lazily loaded workflows", () => {
  afterEach(() => setBuildManifest(undefined))

  it("loads a workflow the build deferred to continue a run this process never started", async () => {
    const wait = createStep({ name: "lazy-wait", async: true }, async () => {})
    const done = createStep("lazy-done", async () => new StepResponse("done"))
    const workflow = createWorkflow({ name: "lazy-run", store: true }, () => {
      wait()
      return new WorkflowResponse(done())
    })

    const store = new MemoryStore()
    const first = service(store)
    await first.module.registerWorkflows([workflow])
    const { transaction } = await first.module.run("lazy-run", {
      transactionId: "lazy-trx",
    })
    await first.engine.shutdown()

    setBuildManifest({ workflows: { "lazy-run": "/never/loaded.js" } })
    const second = service(store)
    expect(second.engine.registry.has("lazy-run")).toBe(false)

    const handle = await second.engine.resume(transaction!.runId)

    expect(second.engine.registry.has("lazy-run")).toBe(true)
    expect(handle.status).toEqual("waiting")
    await second.engine.shutdown()
  })
})
