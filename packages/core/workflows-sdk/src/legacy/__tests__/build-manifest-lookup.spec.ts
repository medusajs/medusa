import { mkdtempSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { setBuildManifest, setDeferredLoadLogger } from "@medusajs/utils"
import { MedusaWorkflow } from "../medusa-workflow"
import { createStep } from "../../utils/composer/create-step"
import { createWorkflow } from "../../utils/composer/create-workflow"
import { StepResponse } from "../../utils/composer/helpers"
import { WorkflowResponse } from "../../utils/composer/helpers/workflow-response"

const LOADS_KEY = "__SDK_LOOKUP_SPEC_LOADS__"
const DEFINE_KEY = "__SDK_LOOKUP_SPEC_DEFINE__"

describe("workflow lookup with a build manifest", () => {
  let file: string
  let loads: string[]
  const warn = jest.fn()

  const step = createStep("lookup-spec-step", async () => new StepResponse(1))
  const define = (id: string) =>
    createWorkflow(id, () => new WorkflowResponse(step()))

  beforeEach(() => {
    warn.mockClear()
    setDeferredLoadLogger({ error: jest.fn(), warn })
    loads = []
    ;(globalThis as any)[LOADS_KEY] = loads
    ;(globalThis as any)[DEFINE_KEY] = define

    // A deferred route file whose workflow id (built at runtime) is unknown
    // to the manifest
    const dir = mkdtempSync(path.join(tmpdir(), "sdk-lookup-spec-"))
    file = path.join(dir, "route.js")
    writeFileSync(
      file,
      `globalThis.${LOADS_KEY}.push("route");` +
        `globalThis.${DEFINE_KEY}("lookup-spec-made-" + "x");`
    )
    setBuildManifest({ routes: { [file]: { methods: ["GET"] } } })
  })

  afterEach(() => {
    setBuildManifest(undefined)
    setDeferredLoadLogger(console)
    MedusaWorkflow.unregisterWorkflow("lookup-spec-made-x")
    delete (globalThis as any)[LOADS_KEY]
    delete (globalThis as any)[DEFINE_KEY]
  })

  it("finds a workflow defined by a deferred file the manifest does not tie to its id", () => {
    expect(MedusaWorkflow.getWorkflow("lookup-spec-made-x")).toBeDefined()
    expect(loads).toEqual(["route"])
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("does not load the deferred files while defining workflows", () => {
    define("lookup-spec-defined-1")
    define("lookup-spec-defined-2")

    expect(loads).toEqual([])
    expect(warn).not.toHaveBeenCalled()
  })

  it("loads them only once when the id is still missing", () => {
    expect(MedusaWorkflow.getWorkflow("lookup-spec-missing")).toBeUndefined()
    expect(MedusaWorkflow.getWorkflow("lookup-spec-missing-2")).toBeUndefined()
    expect(loads).toEqual(["route"])
  })
})
