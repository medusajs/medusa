import { RUNTIME_CALL_ENTRY } from "../runtime/call-entry"

/**
 * A stand-in for the bundle's loader hook: requires for a registered file go
 * through `__medusaCallEntry`, anything else (and what it sends back) to the
 * "disk".
 */
function createLoader() {
  const callEntry = new Function(
    `${RUNTIME_CALL_ENTRY}; return __medusaCallEntry`
  )() as (entry: () => unknown, loadFromDisk: () => unknown) => unknown

  const registry = new Map<string, () => unknown>()
  const diskLoads: string[] = []
  const disk = new Map<string, unknown>()

  const load = (file: string): unknown => {
    const entry = registry.get(file)
    const fromDisk = () => {
      diskLoads.push(file)
      if (!disk.has(file)) {
        throw new Error(`ENOENT: ${file}`)
      }
      return disk.get(file)
    }
    return entry ? callEntry(entry, fromDisk) : fromDisk()
  }

  return { registry, disk, diskLoads, load }
}

/** What the build turns `require(file)` into for a bundled file */
function bundled(evaluate: (exports: Record<string, unknown>) => void) {
  let module: { exports: Record<string, unknown> } | undefined
  return () => {
    if (!module) {
      module = { exports: {} }
      evaluate(module.exports)
    }
    return module.exports
  }
}

describe("bundle entry calls", () => {
  it("answers a bundled file that is required again while it loads, every time", () => {
    const { registry, diskLoads, load } = createLoader()
    const seen: unknown[] = []
    registry.set(
      "workflow.js",
      bundled((exports) => {
        exports.before = true
        // e.g. createWorkflow looking the workflow up, which loads its file
        seen.push(load("workflow.js"), load("workflow.js"), load("workflow.js"))
        exports.after = true
      })
    )

    const result = load("workflow.js") as Record<string, unknown>

    expect(result).toEqual({ before: true, after: true })
    // What it had exported so far, as Node does for a circular require
    expect(seen).toEqual([result, result, result])
    expect(diskLoads).toEqual([])

    // And again once it has loaded
    expect(load("workflow.js")).toBe(result)
    expect(diskLoads).toEqual([])
  })

  it("loads an entry left external from the disk, once per require", () => {
    const { registry, disk, diskLoads, load } = createLoader()
    const addon = { native: true }
    disk.set("addon.js", addon)
    // Left as a plain require, which comes back to the loader
    registry.set("addon.js", () => load("addon.js"))

    expect(load("addon.js")).toBe(addon)
    expect(diskLoads).toEqual(["addon.js"])

    // Known to be external from here on
    expect(load("addon.js")).toBe(addon)
    expect(diskLoads).toEqual(["addon.js", "addon.js"])
  })

  it("keeps bundled and external entries apart when they load each other", () => {
    const { registry, disk, diskLoads, load } = createLoader()
    disk.set("external.js", { name: "external" })
    registry.set("external.js", () => load("external.js"))
    registry.set(
      "app.js",
      bundled((exports) => {
        exports.external = load("external.js")
        exports.self = load("app.js")
      })
    )

    const app = load("app.js") as Record<string, unknown>

    expect(app.external).toEqual({ name: "external" })
    expect(app.self).toBe(app)
    expect(diskLoads).toEqual(["external.js"])
  })

  it("passes on what an entry throws and can be called again", () => {
    const { registry, load } = createLoader()
    let fail = true
    registry.set("flaky.js", () => {
      if (fail) {
        throw new Error("boom")
      }
      return { ok: true }
    })

    expect(() => load("flaky.js")).toThrow("boom")
    fail = false
    expect(load("flaky.js")).toEqual({ ok: true })
  })
})
