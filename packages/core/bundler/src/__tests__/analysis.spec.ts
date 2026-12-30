import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { createBundleAnalysis, writeBundleAnalysis } from "../analysis"
import {
  explainBundle,
  formatExplanation,
  formatSummary,
  summarizeBundle,
} from "../analyze"
import { ANALYSIS_FILE_NAME, MAIN_FILE_NAME } from "../constants"
import { findDuplicatePackages } from "../duplicates"
import { createPathKeys } from "../paths"
import { createTransforms } from "../transforms"

const pkg = (name: string, extra = {}) =>
  JSON.stringify({ name, main: "index.js", ...extra })

/**
 * A project with the compiled app in `.medusa/server` and its packages in
 * `node_modules`, bundled as the build does.
 */
async function build(
  files: Record<string, string>,
  copy: string[] = [],
  externalPackages = new Set<string>()
) {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), "medusa-analysis-"))
  )
  const write = (file: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  for (const [file, content] of Object.entries(files)) {
    write(file, content)
  }
  const outDir = path.join(root, ".medusa/server")
  const nodeModulesRoot = path.join(root, "node_modules")
  const toKey = createPathKeys({ appRoot: outDir, nodeModulesRoot })
  const entryFile = path.join(outDir, "__medusa-entry.js")
  const transform = createTransforms({
    external: externalPackages,
    outDir,
    entryFile,
    toKey,
    isBuildOnlyCommand: () => false,
  })
  const previous = process.cwd()
  // esbuild reports paths relative to its working directory
  process.chdir(root)
  try {
    const result = await require("esbuild").build({
      entryPoints: [path.join(outDir, "index.js")],
      outfile: path.join(outDir, MAIN_FILE_NAME),
      bundle: true,
      metafile: true,
      platform: "node",
      format: "cjs",
      logLevel: "silent",
      plugins: [transform.externals()],
    })
    // What the trace and vendoring put next to the bundle
    for (const file of copy) {
      write(path.join(".medusa/server/node_modules", file), "")
    }
    const warnings: string[] = []
    const options = {
      externalPackages,
      duplicates: findDuplicatePackages(
        Object.keys(result.metafile.inputs).map((file) => path.resolve(file))
      ),
      outDir,
      nodeModulesRoot,
      metafile: result.metafile,
      toKey,
      registry: [toKey(path.join(outDir, "index.js"))],
      unusedModules: { "/x/modules/b.js": "@medusajs/medusa/b" },
      logger: { warn: (message: string) => warnings.push(message) },
    }
    writeBundleAnalysis(options)
    return {
      root,
      outDir,
      warnings,
      analysis: createBundleAnalysis(options),
      options,
    }
  } finally {
    process.chdir(previous)
  }
}

const app = {
  ".medusa/server/index.js": `require("./routes/a"); require("dep"); require("missing-dep"); require("vite"); require("native"); require("fs"); require("./routes/a")`,
  ".medusa/server/routes/a.js": `require("dep/util"); require("copied-dep/page.html"); require("not-copied-dep/page.html"); module.exports = 1`,
  ".medusa/server/entry-only.js": "",
  "node_modules/dep/package.json": pkg("dep"),
  "node_modules/dep/index.js": `module.exports = require("./util")`,
  "node_modules/dep/util.js": `module.exports = "util"`,
  "node_modules/copied-dep/package.json": pkg("copied-dep"),
  "node_modules/copied-dep/index.js": "",
  "node_modules/copied-dep/page.html": "",
  "node_modules/not-copied-dep/package.json": pkg("not-copied-dep"),
  "node_modules/not-copied-dep/index.js": "",
  "node_modules/not-copied-dep/page.html": "",
  "node_modules/native/package.json": pkg("native"),
  "node_modules/native/index.js": "",
  "node_modules/native/addon.node": "",
  "node_modules/vite/package.json": pkg("vite"),
  "node_modules/vite/index.js": "",
}

describe("the bundle's analysis", () => {
  it("distinguishes configured externals from native addons", async () => {
    const { analysis } = await build(
      {
        ...app,
        ".medusa/server/index.js": `require("@scope/lib/sub"); require("native"); require(process.env.DRIVER)`,
        "node_modules/driver/package.json": pkg("driver"),
        "node_modules/driver/index.js": "",
        "node_modules/@scope/lib/package.json": pkg("@scope/lib"),
        "node_modules/@scope/lib/sub.js": "",
      },
      [],
      new Set(["driver", "@scope/lib"])
    )

    expect(analysis.externals.map(({ status }) => status)).toEqual([
      "external",
      "external",
      "vendored",
    ])
    const explanation = explainBundle(analysis, "@scope/lib")
    expect(formatExplanation(explanation)).toContain(
      "listed in bundle.external"
    )
    expect(explanation.externals[0].importedBy).toEqual(["app:index.js"])
    expect(formatExplanation(explainBundle(analysis, "driver"))).toContain(
      "No static import found."
    )
  })

  it("shows duplicate installations with portable locations", async () => {
    const { analysis, root } = await build({
      ".medusa/server/index.js": `require("@medusajs/lib"); require("plugin")`,
      "node_modules/@medusajs/lib/package.json": pkg("@medusajs/lib", {
        version: "1.0.0",
      }),
      "node_modules/@medusajs/lib/index.js": "",
      "node_modules/plugin/index.js": `require("@medusajs/lib")`,
      "node_modules/plugin/node_modules/@medusajs/lib/package.json": pkg(
        "@medusajs/lib",
        { version: "2.0.0" }
      ),
      "node_modules/plugin/node_modules/@medusajs/lib/index.js": "",
    })
    const summary = summarizeBundle(analysis, { limit: 1 })
    expect(formatSummary(summary)).toContain("1.0.0 in nm:@medusajs/lib")
    const explanation = explainBundle(analysis, "@medusajs/lib")
    expect(formatExplanation(explanation)).toContain(
      "2.0.0 in nm:plugin/node_modules/@medusajs/lib"
    )
    expect(explainBundle(analysis, "plugin").duplicates).toEqual([])
    expect(JSON.stringify(analysis)).not.toContain(root)
  })

  it("lists the compiled modules by key with the modules they import", async () => {
    const { analysis } = await build(app)

    expect(analysis.version).toBe(1)
    expect(analysis.modules.map((module) => module.key)).toEqual([
      "app:index.js",
      "app:routes/a.js",
      "nm:dep/index.js",
      "nm:dep/util.js",
    ])
    const [index, route, dep, util] = analysis.modules
    // Deduplicated, ascending
    expect(index.imports).toEqual([1, 2])
    expect(route.imports).toEqual([3])
    expect(dep.imports).toEqual([3])
    expect(util.imports).toBeUndefined()
    expect(index.root).toBe(true)
    expect(route.root).toBeUndefined()
    expect(analysis.modules.every((module) => module.bytes > 0)).toBe(true)
    expect(analysis.leftOut).toEqual(["@medusajs/medusa/b"])
  })

  it("tells what each external is and who requires it", async () => {
    const { analysis } = await build(app, ["copied-dep/page.html"])
    const byRequest = Object.fromEntries(
      analysis.externals.map((external) => [external.request, external])
    )

    // Node's own modules are not listed
    expect(Object.keys(byRequest).sort()).toEqual([
      "copied-dep/page.html",
      "missing-dep",
      "native/index.js",
      "not-copied-dep/page.html",
      "vite",
    ])
    expect(byRequest["missing-dep"]).toEqual({
      request: "missing-dep",
      status: "not-installed",
    })
    expect(byRequest.vite).toEqual({ request: "vite", status: "tooling" })
    // From the app, the copy next to the bundle is found first
    expect(byRequest["copied-dep/page.html"]).toEqual({
      request: "copied-dep/page.html",
      status: "copied",
      resolved: "app:node_modules/copied-dep/page.html",
    })
    // Copied whole, and named by its path in the package
    expect(byRequest["native/index.js"]).toEqual({
      request: "native/index.js",
      status: "vendored",
      resolved: "nm:native/index.js",
    })
    expect(byRequest["not-copied-dep/page.html"]).toEqual({
      request: "not-copied-dep/page.html",
      status: "not-copied",
      resolved: "nm:not-copied-dep/page.html",
    })
    const [index, route] = analysis.modules
    const names = (module: { externals?: number[] }) =>
      (module.externals ?? []).map((i) => analysis.externals[i].request)
    expect(names(index).sort()).toEqual([
      "missing-dep",
      "native/index.js",
      "vite",
    ])
    expect(names(route).sort()).toEqual([
      "copied-dep/page.html",
      "not-copied-dep/page.html",
    ])
  })

  it("tells a dependency a package can do without from one that is missing", async () => {
    const { analysis } = await build({
      ".medusa/server/index.js": `require("builder")`,
      "node_modules/builder/package.json": pkg("builder", {
        peerDependencies: { driver: "*", "@scope/driver": "*" },
        peerDependenciesMeta: { driver: { optional: true } },
        optionalDependencies: { "@scope/extra": "*" },
      }),
      "node_modules/builder/index.js": `require("driver"); require("driver/sub"); require("@scope/extra"); require("@scope/driver")`,
    })

    expect(
      analysis.externals.map(({ request, status }) => [request, status])
    ).toEqual([
      ["@scope/driver", "not-installed"],
      ["@scope/extra", "optional"],
      ["driver", "optional"],
      ["driver/sub", "optional"],
    ])
  })

  it("keeps the same request apart when importers resolve it differently", async () => {
    const { analysis } = await build({
      ".medusa/server/index.js": `require("./one/a"); require("./two/b")`,
      ".medusa/server/one/a.js": `require("twin/x.html")`,
      ".medusa/server/two/b.js": `require("twin/x.html")`,
      ".medusa/server/one/node_modules/twin/package.json": pkg("twin"),
      ".medusa/server/one/node_modules/twin/x.html": "",
      "node_modules/twin/package.json": pkg("twin"),
      "node_modules/twin/x.html": "",
    })

    expect(
      analysis.externals.filter(
        (external) => external.request === "twin/x.html"
      )
    ).toEqual([
      {
        request: "twin/x.html",
        status: "copied",
        resolved: "app:one/node_modules/twin/x.html",
      },
      {
        request: "twin/x.html",
        status: "not-copied",
        resolved: "nm:twin/x.html",
      },
    ])
  })

  it("writes the same file for the same input and never fails the build", async () => {
    const first = await build(app)
    const second = await build(app)
    const report = (dir: string) =>
      readFileSync(path.join(dir, ANALYSIS_FILE_NAME), "utf8")
    expect(report(first.outDir)).toEqual(report(second.outDir))

    // Nowhere to write it
    rmSync(first.outDir, { recursive: true })
    const warnings: string[] = []
    writeBundleAnalysis({
      ...first.options,
      logger: { warn: (message) => warnings.push(message) },
    })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(ANALYSIS_FILE_NAME)
  })
})
