import {
  DEFINED_WORKFLOWS_KEY,
  getDefinedWorkflow,
  registerDefinedWorkflow,
  unregisterDefinedWorkflow,
} from "../defined-workflows"

describe("defined workflows", () => {
  afterEach(() => {
    unregisterDefinedWorkflow("defined-spec")
    delete (globalThis as any)[DEFINED_WORKFLOWS_KEY]
  })

  it("keeps the first definition of an id", () => {
    const first = {}
    registerDefinedWorkflow("defined-spec", first, { scheduled: false })
    registerDefinedWorkflow("defined-spec", {}, { scheduled: false })

    expect(getDefinedWorkflow("defined-spec")).toBe(first)
  })

  it("returns the new definition of an id defined again after unregistering it", () => {
    const reloaded = {}
    registerDefinedWorkflow("defined-spec", {}, { scheduled: false })
    unregisterDefinedWorkflow("defined-spec")
    registerDefinedWorkflow("defined-spec", reloaded, { scheduled: false })

    expect(getDefinedWorkflow("defined-spec")).toBe(reloaded)
  })

  it("records each id once in the collection list", () => {
    const list: unknown[] = [{ id: "already-there", scheduled: false }]
    ;(globalThis as any)[DEFINED_WORKFLOWS_KEY] = list

    registerDefinedWorkflow("already-there", {}, { scheduled: false })
    registerDefinedWorkflow(
      "defined-spec",
      {},
      { file: "/a.js", scheduled: true }
    )
    registerDefinedWorkflow(
      "defined-spec",
      {},
      { file: "/b.js", scheduled: false }
    )
    unregisterDefinedWorkflow("already-there")

    expect(list).toEqual([
      { id: "already-there", scheduled: false },
      { id: "defined-spec", file: "/a.js", scheduled: true },
    ])
  })
})
