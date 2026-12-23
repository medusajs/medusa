import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { createLeftOut } from "../selection"
import { isTraceOutdated, startTrace, traceFiles } from "../trace"

function createProject() {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-trace-")))
  const write = (file: string, content = "") => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  const pkg = (name: string) => JSON.stringify({ name, main: "index.js" })
  write("package.json", pkg("app"))
  write(".medusa/server/src/index.js", `require("direct"); require("./other")`)
  write(
    ".medusa/server/src/other.js",
    `require("fs").readFileSync(__dirname + "/data.txt")`
  )
  write(".medusa/server/src/data.txt")
  write("node_modules/direct/package.json", pkg("direct"))
  write(
    "node_modules/direct/index.js",
    `require("indirect"); require(process.env.NAME + "/x")`
  )
  write("node_modules/indirect/package.json", pkg("indirect"))
  write(
    "node_modules/indirect/index.js",
    `require("fs").readFileSync(__dirname + "/asset.txt")`
  )
  write("node_modules/indirect/asset.txt")
  write("node_modules/@medusajs/medusa/package.json", pkg("@medusajs/medusa"))
  write("node_modules/@medusajs/medusa/dist/index.js")
  const outDir = path.join(root, ".medusa/server")
  const medusaDist = path.join(root, "node_modules/@medusajs/medusa/dist")
  return {
    root,
    input: {
      entries: [path.join(outDir, "src/index.js")],
      outDir,
      nodeModulesRoot: path.join(root, "node_modules"),
      directory: root,
      leftOut: {
        unusedModules: [],
        bundleDir: path.join(medusaDist, "commands/utils/bundle") + path.sep,
        medusaDist,
      },
    },
  }
}

describe("traceFiles", () => {
  it("lists what the entries load, what they reach other than by a require, and what the app loads itself", async () => {
    const { root, input } = createProject()
    const file = (relative: string) => path.join(root, relative)

    const trace = await traceFiles(input)

    expect(trace.files).toEqual(
      expect.arrayContaining([
        file(".medusa/server/src/index.js"),
        file(".medusa/server/src/other.js"),
        file(".medusa/server/src/data.txt"),
        file("node_modules/direct/index.js"),
        file("node_modules/indirect/index.js"),
        file("node_modules/indirect/asset.txt"),
      ])
    )
    expect(trace.dynamic).toContain(file("node_modules/indirect/asset.txt"))
    expect(trace.dynamic).not.toContain(file("node_modules/direct/index.js"))
    expect(trace.fromApp).toContain(file("node_modules/direct/index.js"))
    expect(trace.fromApp).not.toContain(file("node_modules/indirect/index.js"))
    // Files of the app aren't what the app loads from a package
    expect(trace.fromApp).not.toContain(file(".medusa/server/src/other.js"))
  })

  it("gives the same result when started ahead", async () => {
    const { input } = createProject()

    const started = startTrace(input)

    expect(await started.result).toEqual(await traceFiles(input))
  })
})

describe("analyzeInWorkers", () => {
  // Run from the TypeScript sources there is no compiled worker, so this
  // traces with the compiled files: CI builds the packages before the unit tests
  it("traces the same files as the analysis on the main thread", async () => {
    const compiled: typeof import("../trace") = require("../../dist/trace")
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
    const { input } = createProject()
    const sorted = (trace: Awaited<ReturnType<typeof traceFiles>>) => ({
      files: [...trace.files].sort(),
      dynamic: [...trace.dynamic].sort(),
      fromApp: [...trace.fromApp].sort(),
    })

    try {
      const inWorkers = await compiled.traceFiles(input)

      expect(warn).not.toHaveBeenCalled()
      expect(sorted(inWorkers)).toEqual(sorted(await traceFiles(input)))
    } finally {
      warn.mockRestore()
    }
  })
})

describe("isTraceOutdated", () => {
  const trace = {
    files: [],
    dynamic: [],
    fromApp: ["/project/node_modules/direct/index.js"],
  }

  it("is when the app loads a package that was copied next to the bundle", () => {
    expect(isTraceOutdated(trace, ["/project/node_modules/direct"])).toBe(true)
  })

  it("isn't when only packages load the copied ones", () => {
    expect(isTraceOutdated(trace, ["/project/node_modules/indirect"])).toBe(
      false
    )
    expect(isTraceOutdated(trace, ["/project/node_modules/direct-other"])).toBe(
      false
    )
    expect(isTraceOutdated(trace, [])).toBe(false)
  })
})

describe("createLeftOut", () => {
  it("matches what a build keeps out of the bundle", () => {
    const { input } = createProject()
    const { medusaDist, bundleDir } = input.leftOut
    const unused = path.join(medusaDist, "modules/file-s3.js")
    const leftOut = createLeftOut({ ...input.leftOut, unusedModules: [unused] })

    expect(leftOut(unused)).toBe(true)
    expect(leftOut(path.join(bundleDir, "collect.js"))).toBe(true)
    expect(leftOut(path.join(medusaDist, "commands/build.js"))).toBe(true)
    expect(
      leftOut("/x/node_modules/@medusajs/utils/dist/__tests__/a.spec.js")
    ).toBe(true)
    expect(leftOut(path.join(medusaDist, "commands/start.js"))).toBe(false)
    expect(leftOut(path.join(medusaDist, "modules/file-local.js"))).toBe(false)
  })
})
