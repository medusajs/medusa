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
        [write(
          "subscriber.js",
          "exports.default = () => {}; exports.config = { event: 'a' }"
        )]: { config: { event: "a" } },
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
    expect(failures[0].reason).toBe(
      "it records the methods GET, POST, the file exports GET"
    )
    expect(failures.map(({ mismatch }) => !!mismatch)).toEqual([
      true,
      false,
      false,
      false,
    ])
    expect(failures[1].reason).toContain("Cannot find module")
    expect(failures[1].reason).toContain("not part of this bundle")
    // A single line each
    expect(failures.every(({ reason }) => !reason.includes("\n"))).toBe(true)
  })
})

describe("checkDeferredLoads: the manifest against the files", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "medusa-check-match-"))
  const write = (name: string, source: string) => {
    const file = path.join(dir, name)
    writeFileSync(file, source)
    return file
  }
  const reasonsOf = async (manifest: BuildManifest) => {
    setBuildManifest(manifest)
    const { failures } = await checkDeferredLoads(manifest)
    expect(failures.every(({ mismatch }) => mismatch)).toBe(true)
    return failures.map(({ reason }) => reason)
  }

  beforeAll(() => setDeferredLoadLogger({ error: () => {} }))
  afterEach(() => setBuildManifest(undefined))

  it("accepts routes and subscribers recorded as they are", async () => {
    const reasons = await reasonsOf({
      routes: {
        [write(
          "ok-route.js",
          "exports.POST = () => {}; exports.GET = () => {}; exports.AUTHENTICATE = false; exports.helper = () => {}; exports.PUT = 'not a handler'"
        )]: { methods: ["POST", "GET"], authenticate: false },
      },
      subscribers: {
        [write(
          "ok-subscriber.js",
          "exports.default = () => {}; exports.config = { event: ['a', 'b'], context: { subscriberId: 'x' } }"
        )]: {
          config: { context: { subscriberId: "x" }, event: ["a", "b"] },
        },
      },
    })

    expect(reasons).toEqual([])
  })

  it("reports a method the manifest doesn't record", async () => {
    const reasons = await reasonsOf({
      routes: {
        [write(
          "extra.js",
          "exports.GET = () => {}; exports.DELETE = () => {}"
        )]: { methods: ["GET"] },
      },
    })

    expect(reasons).toEqual([
      "it records the methods GET, the file exports GET, DELETE",
    ])
  })

  it("reports AUTHENTICATE and CORS recorded differently", async () => {
    const reasons = await reasonsOf({
      routes: {
        [write(
          "open.js",
          "exports.GET = () => {}; exports.AUTHENTICATE = false"
        )]: { methods: ["GET"] },
        [write("cors.js", "exports.GET = () => {}; exports.CORS = true")]: {
          methods: ["GET"],
          cors: false,
        },
      },
    })

    expect(reasons).toEqual([
      "it records AUTHENTICATE as undefined, the file exports false",
      "it records CORS as false, the file exports true",
    ])
  })

  it("reports a subscriber config recorded differently", async () => {
    const reasons = await reasonsOf({
      subscribers: {
        [write(
          "other-event.js",
          "exports.default = () => {}; exports.config = { event: 'b' }"
        )]: { config: { event: "a" } },
        [write("no-handler.js", "exports.config = { event: 'a' }")]: {
          config: { event: "a" },
        },
      },
    })

    expect(reasons).toEqual([
      'it records the config {"event":"a"}, the file exports {"event":"b"}',
      "the file does not export a default handler",
    ])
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
      "Failed to load module rbac: nope\n1 of 3 deferred resources failed to load or don't match the build manifest"
    )
    expect(
      formatDeferredLoadCheck({
        total: 1,
        failures: [
          { kind: "route", target: "/a.js", reason: "nope", mismatch: true },
        ],
      })
    ).toContain("The build manifest is wrong about route /a.js: nope")
    expect(formatDeferredLoadCheck({ total: 3, failures: [] })).toBe(
      "Loaded 3 deferred resources"
    )
  })
})
