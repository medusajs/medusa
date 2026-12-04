import { mkdtempSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  DeferredLoadError,
  resetDeferredLoadLog,
  setDeferredLoadLogger,
} from "../deferred-load"
import {
  getBuildManifest,
  loadDeferredFilesOnce,
  loadWorkflowFromManifest,
  loadWorkflowHooksFromManifest,
  setBuildManifest,
  setWorkflowBeingDefined,
} from "../build-manifest"

const LOADS_KEY = "__BUILD_MANIFEST_SPEC_LOADS__"

function writeModule(dir: string, name: string, body = "") {
  const file = path.join(dir, `${name}.js`)
  writeFileSync(
    file,
    `globalThis.${LOADS_KEY}.push(${JSON.stringify(name)});\n${body}`
  )
  return file
}

describe("build manifest", () => {
  let dir: string
  let loads: string[]

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "build-manifest-"))
    loads = []
    ;(globalThis as any)[LOADS_KEY] = loads
  })

  afterEach(() => {
    setBuildManifest(undefined)
    resetDeferredLoadLog()
    delete (globalThis as any)[LOADS_KEY]
  })

  it("stores the manifest globally", () => {
    expect(getBuildManifest()).toBeUndefined()
    setBuildManifest({ workflows: {} })
    expect(getBuildManifest()).toEqual({ workflows: {} })
  })

  describe("loadWorkflowFromManifest", () => {
    it("loads the file that defines the workflow", () => {
      const file = writeModule(dir, "workflow")
      setBuildManifest({ workflows: { "my-workflow": file } })

      expect(loadWorkflowFromManifest("my-workflow")).toBe(true)
      expect(loads).toEqual(["workflow"])
    })

    it("wraps a failing workflow file in a DeferredLoadError", () => {
      const file = path.join(dir, "workflow-failing.js")
      writeFileSync(file, `throw new Error("boom")`)
      setBuildManifest({ workflows: { failing: file } })

      expect.assertions(3)
      try {
        loadWorkflowFromManifest("failing")
      } catch (e) {
        expect(DeferredLoadError.isDeferredLoadError(e)).toBe(true)
        expect(e.kind).toBe("workflow")
        expect(e.target).toBe("failing")
      }
    })

    it("returns false for workflows not in the manifest", () => {
      expect(loadWorkflowFromManifest("my-workflow")).toBe(false)

      setBuildManifest({ workflows: {} })
      expect(loadWorkflowFromManifest("my-workflow")).toBe(false)
    })

    it("doesn't recurse when the file looks the workflow up while loading", () => {
      const file = writeModule(
        dir,
        "recursive-workflow",
        `globalThis.${LOADS_KEY}.push(require(${JSON.stringify(
          require.resolve("../build-manifest")
        )}).loadWorkflowFromManifest("recursive"));`
      )
      setBuildManifest({ workflows: { recursive: file } })

      expect(loadWorkflowFromManifest("recursive")).toBe(true)
      expect(loads).toEqual(["recursive-workflow", false])
    })
  })

  describe("loadWorkflowHooksFromManifest", () => {
    it("loads each hook file once", () => {
      const first = writeModule(dir, "hook-a")
      const second = writeModule(dir, "hook-b")
      setBuildManifest({
        workflowHooks: { "hooked-workflow": [first, second] },
      })

      loadWorkflowHooksFromManifest("hooked-workflow")
      loadWorkflowHooksFromManifest("hooked-workflow")

      expect(loads).toEqual(["hook-a", "hook-b"])
    })

    it("skips hooks while the workflow is being defined", () => {
      const file = writeModule(dir, "hook-defining")
      setBuildManifest({ workflowHooks: { "defining-workflow": [file] } })

      setWorkflowBeingDefined("defining-workflow", true)
      loadWorkflowHooksFromManifest("defining-workflow")
      expect(loads).toEqual([])

      setWorkflowBeingDefined("defining-workflow", false)
      loadWorkflowHooksFromManifest("defining-workflow")
      expect(loads).toEqual(["hook-defining"])
    })

    it("wraps a hook file that failed to load in a DeferredLoadError", () => {
      const file = path.join(dir, "hook-wrapped.js")
      writeFileSync(file, `throw new Error("boom")`)
      setBuildManifest({ workflowHooks: { "wrapped-workflow": [file] } })

      expect.assertions(3)
      try {
        loadWorkflowHooksFromManifest("wrapped-workflow")
      } catch (e) {
        expect(DeferredLoadError.isDeferredLoadError(e)).toBe(true)
        expect(e.kind).toBe("workflow-hook")
        expect(e.cause.message).toBe("boom")
      }
    })

    it("retries a hook file that failed to load", () => {
      const file = path.join(dir, "hook-failing.js")
      writeFileSync(file, `throw new Error("not yet")`)
      setBuildManifest({ workflowHooks: { "failing-workflow": [file] } })

      expect(() => loadWorkflowHooksFromManifest("failing-workflow")).toThrow(
        "not yet"
      )
      expect(() => loadWorkflowHooksFromManifest("failing-workflow")).toThrow(
        "not yet"
      )
    })
  })
  describe("loadDeferredFilesOnce", () => {
    const logger = { error: jest.fn(), warn: jest.fn() }

    beforeEach(() => {
      logger.error.mockClear()
      logger.warn.mockClear()
      setDeferredLoadLogger(logger)
    })

    afterEach(() => {
      setDeferredLoadLogger(console)
    })

    it("does nothing without a build manifest", () => {
      expect(loadDeferredFilesOnce("x")).toBe(false)
      expect(loads).toEqual([])
      expect(logger.warn).not.toHaveBeenCalled()
    })

    it("loads each deferred file once, deduplicated, in order", () => {
      const route = writeModule(dir, "route")
      const subscriber = writeModule(dir, "subscriber")
      const lazy = writeModule(dir, "lazy")
      const hook = writeModule(dir, "hook")
      const workflow = writeModule(dir, "workflow")
      setBuildManifest({
        // Listed in reverse of the expected order on purpose
        workflows: { a: workflow, b: route },
        workflowHooks: { a: [hook, lazy], b: [hook] },
        lazyWorkflowFiles: [lazy, subscriber],
        subscribers: { [subscriber]: { config: {} } },
        routes: {
          [route]: { methods: ["GET"] },
        },
      })

      expect(loadDeferredFilesOnce("made-x")).toBe(true)
      expect(loads).toEqual(["route", "subscriber", "lazy", "hook", "workflow"])
    })

    it("warns once, naming the workflow id", () => {
      setBuildManifest({ lazyWorkflowFiles: [writeModule(dir, "lazy")] })

      loadDeferredFilesOnce("made-x")
      loadDeferredFilesOnce("made-y")

      expect(logger.warn).toHaveBeenCalledTimes(1)
      expect(logger.warn.mock.calls[0][0]).toContain('"made-x"')
      expect(logger.warn.mock.calls[0][0]).toContain(
        "not in the build manifest"
      )
    })

    it("runs once per process", () => {
      setBuildManifest({ lazyWorkflowFiles: [writeModule(dir, "lazy")] })

      expect(loadDeferredFilesOnce("x")).toBe(true)
      expect(loadDeferredFilesOnce("x")).toBe(false)
      expect(loads).toEqual(["lazy"])
    })

    it("keeps loading when a file throws", () => {
      const failing = path.join(dir, "failing.js")
      writeFileSync(failing, `throw new Error("boom")`)
      setBuildManifest({
        lazyWorkflowFiles: [failing, writeModule(dir, "after")],
      })

      expect(loadDeferredFilesOnce("x")).toBe(true)
      expect(loads).toEqual(["after"])
      expect(logger.error).toHaveBeenCalledTimes(1)
      expect(logger.error.mock.calls[0][0]).toContain("boom")
    })

    it("returns false when called again while loading", () => {
      const file = writeModule(
        dir,
        "reentrant",
        `globalThis.${LOADS_KEY}.push("inner:" + require(${JSON.stringify(
          path.resolve(__dirname, "../build-manifest")
        )}).loadDeferredFilesOnce("y"));`
      )
      setBuildManifest({ lazyWorkflowFiles: [file] })

      expect(loadDeferredFilesOnce("x")).toBe(true)
      expect(loads).toEqual(["reentrant", "inner:false"])
    })
  })
})
