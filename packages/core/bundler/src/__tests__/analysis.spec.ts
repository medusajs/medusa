import {
  existsSync,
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
import { ANALYSIS_FILE_NAME, MAIN_FILE_NAME } from "../constants"
import { createPathKeys } from "../paths"
import { findModule } from "../positions"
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
  { analyze = false }: { analyze?: boolean } = {}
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
    outDir,
    entryFile,
    toKey,
    isBuildOnlyCommand: () => false,
    stripSourceMapComments: analyze,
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
      plugins: [transform.externals(), transform.sources],
      ...(analyze ? { sourcemap: "external", sourcesContent: false } : {}),
    })
    const mainFile = path.join(outDir, MAIN_FILE_NAME)
    const mapFile = mainFile + ".map"
    // What the trace and vendoring put next to the bundle
    for (const file of copy) {
      write(path.join(".medusa/server/node_modules", file), "")
    }
    const warnings: string[] = []
    const options = {
      outDir,
      nodeModulesRoot,
      metafile: result.metafile,
      toKey,
      registry: [toKey(path.join(outDir, "index.js"))],
      unusedModules: { "/x/modules/b.js": "@medusajs/medusa/b" },
      embedded: { "nm:dep/package.json": "{}" },
      sourceMap: analyze ? readFileSync(mapFile, "utf8") : undefined,
      logger: { warn: (message: string) => warnings.push(message) },
    }
    writeBundleAnalysis(options)
    return {
      root,
      outDir,
      warnings,
      analysis: createBundleAnalysis(options),
      options,
      main: readFileSync(mainFile),
      hasMap: existsSync(mapFile),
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
    expect(analysis.embedded).toEqual({ files: 1, bytes: 2 })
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

  it("marks an installed package the bundle has no copy of", async () => {
    const { analysis } = await build(app)

    expect(analysis.externals).toContainEqual({
      request: "not-copied-dep/page.html",
      status: "not-copied",
      resolved: "nm:not-copied-dep/page.html",
    })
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

  it("lists the packages copied next to the bundle, by name", async () => {
    const { analysis } = await build(app, [
      "copied-dep/package.json",
      "copied-dep/index.js",
      "copied-dep/node_modules/@scope/inner/package.json",
      "copied-dep/node_modules/@scope/inner/lib/file.js",
      ".pnpm/pnpm-dep@1/node_modules/pnpm-dep/package.json",
    ])

    expect(analysis.copied.map(({ name, files }) => [name, files])).toEqual([
      ["@scope/inner", 2],
      ["copied-dep", 2],
      ["pnpm-dep", 1],
    ])
  })

  it("writes the same file for the same input and never fails the build", async () => {
    const first = await build(app)
    const second = await build(app)
    const { analysis } = first

    expect(JSON.stringify(analysis)).toEqual(JSON.stringify(second.analysis))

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

  describe("positions", () => {
    // What tsc leaves: the compiled file and a map to the TypeScript source
    const compiled = (name: string, body: string) => ({
      [`.medusa/server/${name}.js`]: `${body}\n//# sourceMappingURL=${name}.js.map\n`,
      [`.medusa/server/${name}.js.map`]: JSON.stringify({
        version: 3,
        sources: [`../../src/${name}.ts`],
        names: [],
        mappings: "AAAA",
      }),
    })
    const modules = {
      ...compiled(
        "index",
        `const a = require("./a")\nconst b = require("./b")\nconst data = require("./data.json")\nmodule.exports = [a, b, data]`
      ),
      ...compiled("a", `module.exports = function first() { return 1 }`),
      ...compiled("b", `module.exports = function second() { return 2 }`),
      ".medusa/server/data.json": `{"x": 1}`,
    }

    it("is not written without the analyze option", async () => {
      const { analysis, hasMap } = await build(modules)

      expect(analysis.positions).toBeUndefined()
      expect(hasMap).toBe(false)
    })

    it("names the compiled files, not what they were compiled from", async () => {
      const { analysis, main } = await build(modules, [], { analyze: true })
      const keys = analysis.modules.map((module) => module.key)
      expect(keys).toEqual([
        "app:a.js",
        "app:b.js",
        "app:data.json",
        "app:index.js",
      ])

      const runs = analysis.positions!
      // esbuild's helpers come first and belong to no module
      expect(runs[0]).toEqual([0, 0, -1])
      const modulesInRuns = new Set(runs.map(([, , module]) => module))
      expect(modulesInRuns).toEqual(new Set([-1, 0, 1, 2, 3]))

      // Each function resolves to the module it was written in
      const lines = main.toString("utf8").split("\n")
      const at = (text: string) => {
        const line = lines.findIndex((l) => l.includes(text))
        return findModule(runs, line, lines[line].indexOf(text))
      }
      expect(at("function first")).toBe(0)
      expect(at("function second")).toBe(1)
      // A JSON file is not read by the sources plugin and is mapped to itself
      expect(at("x: 1")).toBe(2)
      // And the helper that evaluates each module to none
      expect(at("function __require")).toBe(-1)
    })

    it("leaves the main file as it is without the map", async () => {
      const plain = await build(modules)
      const analyzed = await build(modules, [], { analyze: true })

      // The folder's name is in the comments esbuild writes
      const text = (file: Buffer) =>
        file.toString("utf8").replace(/medusa-analysis-\w+/g, "dir")
      expect(text(analyzed.main)).toBe(text(plain.main))
      expect(analyzed.main.toString("utf8")).not.toContain("sourceMappingURL")
    })
  })
})
