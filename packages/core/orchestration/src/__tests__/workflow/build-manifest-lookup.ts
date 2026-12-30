import { mkdtempSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { setBuildManifest, setDeferredLoadLogger } from "@medusajs/utils"
import { GlobalWorkflow } from "../../workflow/global-workflow"
import { LocalWorkflow } from "../../workflow/local-workflow"
import { WorkflowManager } from "../../workflow/workflow-manager"
import { WorkflowScheduler } from "../../workflow/scheduler"
import { MockSchedulerStorage } from "../../__fixtures__/mock-scheduler-storage"

WorkflowScheduler.setStorage(new MockSchedulerStorage())

const REGISTER_KEY = "__LOOKUP_SPEC_REGISTER__"
const LOADS_KEY = "__LOOKUP_SPEC_LOADS__"

describe("workflow lookup with a build manifest", () => {
  let file: string
  let loads: string[]

  const handlers = () => {
    const map = new Map()
    map.set("foo", { invoke: jest.fn().mockResolvedValue({}) })
    return map
  }
  const flow = { action: "foo" }

  beforeEach(() => {
    WorkflowManager.unregisterAll()
    setDeferredLoadLogger({ error: jest.fn(), warn: jest.fn() })
    loads = []
    ;(globalThis as any)[LOADS_KEY] = loads
    // The deferred file defines a workflow whose id the manifest doesn't know
    ;(globalThis as any)[REGISTER_KEY] = () =>
      WorkflowManager.register("made-x", flow, handlers())

    const dir = mkdtempSync(path.join(tmpdir(), "lookup-spec-"))
    file = path.join(dir, "route.js")
    writeFileSync(
      file,
      `globalThis.${LOADS_KEY}.push("route");globalThis.${REGISTER_KEY}();`
    )
    setBuildManifest({ routes: { [file]: { methods: ["GET"] } } })
  })

  afterEach(() => {
    setBuildManifest(undefined)
    setDeferredLoadLogger(console)
    delete (globalThis as any)[REGISTER_KEY]
    delete (globalThis as any)[LOADS_KEY]
  })

  it("finds a workflow defined by a deferred file the manifest does not tie to its id", () => {
    const workflow = WorkflowManager.getWorkflow("made-x", { resolve: true })

    expect(workflow?.id).toBe("made-x")
    expect(loads).toEqual(["route"])
  })

  it("resolves it when running through GlobalWorkflow", async () => {
    await expect(
      new GlobalWorkflow(new Map() as any).run("made-x", "trx-1")
    ).resolves.toBeDefined()
    expect(loads).toEqual(["route"])
  })

  it("resolves it when building a LocalWorkflow", () => {
    expect(() => new LocalWorkflow("made-x")).not.toThrow()
    expect(loads).toEqual(["route"])
  })

  it("still reports an id nothing defines as not found", () => {
    expect(() => new LocalWorkflow("nope")).toThrow(
      'Workflow with id "nope" not found.'
    )
    expect(loads).toEqual(["route"])
  })

  it("does not load deferred files for a plain lookup (defining a workflow)", () => {
    expect(WorkflowManager.getWorkflow("made-x")).toBeUndefined()
    expect(loads).toEqual([])
  })
})
