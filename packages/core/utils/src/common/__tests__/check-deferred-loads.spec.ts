import { mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { BuildManifest, setBuildManifest } from "../build-manifest"
import { setDeferredLoadLogger } from "../deferred-load"
import {
  checkDeferredLoads,
  formatDeferredLoadCheck,
} from "../check-deferred-loads"

describe("checkDeferredLoads", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "medusa-check-"))
  const write = (name: string, source: string) => {
    const file = path.join(dir, name)
    writeFileSync(file, source)
    return file
  }

  beforeAll(() => setDeferredLoadLogger({ error: () => {} }))
  afterEach(() => setBuildManifest(undefined))

  it("loads everything the manifest deferred and counts it", async () => {
    const manifest: BuildManifest = {
      routes: {
        [write("route.js", "exports.GET = () => {}")]: { methods: ["GET"] },
      },
      middlewares: {
        [write("middlewares.js", "exports.default = { routes: [] }")]: {
          routes: [],
        },
      },
      subscribers: {
        [write("subscriber.js", "exports.default = () => {}")]: { config: {} },
      },
      workflows: { "a-workflow": write("workflow.js", "exports.a = 1") },
      workflowHooks: { "a-workflow": [write("hook.js", "exports.hook = 1")] },
    }
    setBuildManifest(manifest)

    expect(await checkDeferredLoads(manifest)).toEqual({
      total: 5,
      failures: [],
    })
  })

  it("reports each failure with its kind, target and reason", async () => {
    const missing = path.join(dir, "missing.js")
    const manifest: BuildManifest = {
      routes: {
        [write("no-post.js", "exports.GET = () => {}")]: {
          methods: ["GET", "POST"],
        },
        [missing]: { methods: ["GET"] },
      },
      subscribers: {
        [write("throws.js", "throw new Error('boom')")]: { config: {} },
      },
      workflows: { "lost-workflow": missing },
    }
    setBuildManifest(manifest)

    const { total, failures } = await checkDeferredLoads(manifest)

    expect(total).toBe(4)
    expect(
      failures.map(({ kind, target }) => [kind, path.basename(target)])
    ).toEqual([
      ["route", "no-post.js"],
      ["route", "missing.js"],
      ["subscriber", "throws.js"],
      ["workflow", "lost-workflow"],
    ])
    expect(failures[0].reason).toBe("the file does not export a POST handler")
    expect(failures[1].reason).toContain("Cannot find module")
    expect(failures[1].reason).toContain("not part of this bundle")
    // A single line each
    expect(failures.every(({ reason }) => !reason.includes("\n"))).toBe(true)
  })
})

describe("formatDeferredLoadCheck", () => {
  it("prints a line per failure and a summary", () => {
    expect(
      formatDeferredLoadCheck({
        total: 3,
        failures: [{ kind: "module", target: "rbac", reason: "nope" }],
      })
    ).toBe(
      "Failed to load module rbac: nope\n1 of 3 deferred resources failed to load"
    )
    expect(formatDeferredLoadCheck({ total: 3, failures: [] })).toBe(
      "Loaded 3 deferred resources"
    )
  })
})
