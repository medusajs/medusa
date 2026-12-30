import { execFileSync } from "child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { EXTERNAL_PREFIX } from "../constants"
import {
  resolveExternalPackages,
  warnMissingExternalPackages,
} from "../external"
import { createPathKeys } from "../paths"
import { createRegistrable } from "../selection"
import { createTransforms } from "../transforms"
import { vendorPackages } from "../trace"

const tmp = () => realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-ext-")))

function createApp(files: Record<string, string>) {
  const root = tmp()
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  return root
}

const pkg = (name: string, extra = {}) =>
  JSON.stringify({ name, main: "index.js", ...extra })

async function bundle(
  root: string,
  external: string[],
  {
    outfile,
    toKey = (file) => file,
  }: { outfile?: string; toKey?: (file: string) => string } = {}
) {
  const transform = createTransforms({
    outDir: path.join(root, "app"),
    entryFile: path.join(root, "__entry.js"),
    toKey,
    isBuildOnlyCommand: () => false,
    external: new Set(external),
  })
  const result = await require("esbuild").build({
    entryPoints: [path.join(root, "app/index.js")],
    bundle: true,
    write: !!outfile,
    outfile,
    metafile: true,
    platform: "node",
    format: "cjs",
    logLevel: "silent",
    plugins: [transform.externals()],
  })
  return {
    inputs: Object.keys(result.metafile.inputs).map((input) =>
      path.relative(root, path.resolve(input))
    ),
    externals: Object.values<any>(result.metafile.inputs)
      .flatMap((input) => input.imports)
      .filter((imported) => imported.external)
      .map((imported) => imported.path)
      .sort(),
    vendorRoots: transform.vendorRoots,
  }
}

describe("bundle.external", () => {
  it("leaves a named package external, by name, subpath or path, and vendors its root", async () => {
    const root = createApp({
      "app/index.js": `require("dep"); require("dep/lib/util"); require("../node_modules/dep/lib/other.js"); require("plain")`,
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
      "node_modules/dep/lib/util.js": "",
      "node_modules/dep/lib/other.js": "",
      // A folder with its own package.json belongs to the package around it
      "node_modules/dep/lib/package.json": "{}",
      "node_modules/plain/package.json": pkg("plain"),
      "node_modules/plain/index.js": "",
    })

    const { inputs, externals, vendorRoots } = await bundle(root, ["dep"])

    expect(inputs.sort()).toEqual([
      "app/index.js",
      "node_modules/plain/index.js",
    ])
    expect(externals).toEqual([
      `${EXTERNAL_PREFIX}nm:dep/index.js`,
      `${EXTERNAL_PREFIX}nm:dep/lib/other.js`,
      `${EXTERNAL_PREFIX}nm:dep/lib/util.js`,
    ])
    expect([...vendorRoots]).toEqual([path.join(root, "node_modules/dep")])
  })

  it("leaves every installed copy of the package external", async () => {
    const root = createApp({
      "app/index.js": `require("dep"); require("./plugin/index")`,
      "app/plugin/index.js": `require("dep")`,
      "app/plugin/node_modules/dep/package.json": pkg("dep"),
      "app/plugin/node_modules/dep/index.js": "",
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
    })

    const { inputs, vendorRoots } = await bundle(root, ["dep"])

    expect(inputs.sort()).toEqual(["app/index.js", "app/plugin/index.js"])
    expect(vendorRoots.size).toBe(2)
  })

  it("keeps a named package that is build tooling external, and copies it with what it needs", async () => {
    const root = createApp({
      "app/index.js": `require("vite"); require("../node_modules/vite/lib.js")`,
      "node_modules/vite/package.json": pkg("vite", {
        dependencies: { rollup: "*" },
      }),
      "node_modules/vite/index.js": "",
      "node_modules/vite/lib.js": "",
      "node_modules/rollup/package.json": pkg("rollup"),
      "node_modules/rollup/index.js": "",
    })
    const outDir = tmp()

    const { externals, vendorRoots } = await bundle(root, ["vite"])
    const copied = vendorPackages(vendorRoots, outDir)

    expect(externals).toEqual([
      `${EXTERNAL_PREFIX}nm:vite/index.js`,
      `${EXTERNAL_PREFIX}nm:vite/lib.js`,
    ])
    // Build tooling the trace would skip comes along as a dependency
    expect([...copied.keys()].sort()).toEqual(["rollup", "vite"])
    expect(existsSync(path.join(outDir, "node_modules/rollup/index.js"))).toBe(
      true
    )
  })

  it("runs a package that requires an optional dependency by a computed name", async () => {
    const platform = `dep-${process.platform}`
    const root = createApp({
      "app/index.js": `console.log(require("dep")())`,
      "node_modules/dep/package.json": pkg("dep", {
        optionalDependencies: { [platform]: "*" },
      }),
      "node_modules/dep/index.js": `module.exports = () => require("dep-" + process.platform).value`,
      [`node_modules/${platform}/package.json`]: pkg(platform),
      [`node_modules/${platform}/index.js`]: `exports.value = "from the platform package"`,
    })
    // Apart from the project, so nothing finds its node_modules by climbing
    const outDir = tmp()
    const outfile = path.join(outDir, "main.js")
    // What the bundle's entry does for external keys
    const loader = path.join(outDir, "loader.js")
    writeFileSync(
      loader,
      `const Module = require("module"), path = require("path"), load = Module._load;
Module._load = function (request, ...rest) {
  if (request.startsWith(${JSON.stringify(EXTERNAL_PREFIX + "nm:")})) {
    request = path.join(${JSON.stringify(outDir)}, "node_modules", request.slice(${
      (EXTERNAL_PREFIX + "nm:").length
    }));
  }
  return load.call(this, request, ...rest);
};`
    )
    const run = () =>
      execFileSync("node", ["-r", loader, outfile], { stdio: "pipe" })
        .toString()
        .trim()

    const without = await bundle(root, [], { outfile })
    expect(without.vendorRoots.size).toBe(0)
    expect(run).toThrow()

    const { vendorRoots } = await bundle(root, ["dep"], { outfile })
    vendorPackages(vendorRoots, outDir)

    expect(existsSync(path.join(outDir, "node_modules/dep/index.js"))).toBe(
      true
    )
    expect(existsSync(path.join(outDir, `node_modules/${platform}`))).toBe(true)
    expect(run()).toBe("from the platform package")
  })

  it("copies two installed versions at their installed paths (pnpm), each found by its own dependents", async () => {
    // pnpm's layout: each package in .pnpm with links to its dependencies
    // next to it, and links for the project's direct dependencies
    const store = (name: string, version: string) =>
      `node_modules/.pnpm/${name}@${version}/node_modules/${name}`
    const files: Record<string, string> = {
      "app/index.js": `console.log(require("lib-a") + "," + require("lib-b"))`,
    }
    for (const [lib, version] of [
      ["lib-a", "1.0.0"],
      ["lib-b", "2.0.0"],
    ]) {
      files[`${store(lib, "1.0.0")}/package.json`] = pkg(lib, {
        dependencies: { dep: version },
      })
      files[`${store(lib, "1.0.0")}/index.js`] =
        `module.exports = require("dep")()`
      files[`${store("dep", version)}/package.json`] = pkg("dep", {
        version,
        dependencies: { helper: "*" },
      })
      files[`${store("dep", version)}/index.js`] =
        `module.exports = () => require("helper") + "${version}"`
    }
    files[`${store("helper", "1.0.0")}/package.json`] = pkg("helper")
    files[`${store("helper", "1.0.0")}/index.js`] = `module.exports = "dep "`
    const root = createApp(files)
    const link = (from: string, to: string) =>
      symlinkSync(
        path.relative(path.dirname(path.join(root, from)), path.join(root, to)),
        path.join(root, from)
      )
    for (const [lib, version] of [
      ["lib-a", "1.0.0"],
      ["lib-b", "2.0.0"],
    ]) {
      link(`node_modules/${lib}`, store(lib, "1.0.0"))
      link(
        `node_modules/.pnpm/${lib}@1.0.0/node_modules/dep`,
        store("dep", version)
      )
      link(
        `node_modules/.pnpm/dep@${version}/node_modules/helper`,
        store("helper", "1.0.0")
      )
    }
    const nodeModulesRoot = path.join(root, "node_modules")
    const outDir = tmp()
    const outfile = path.join(outDir, "main.js")
    const loader = path.join(outDir, "loader.js")
    writeFileSync(
      loader,
      `const Module = require("module"), path = require("path"), load = Module._load;
Module._load = function (request, ...rest) {
  if (request.startsWith(${JSON.stringify(EXTERNAL_PREFIX + "nm:")})) {
    request = path.join(${JSON.stringify(outDir)}, "node_modules", request.slice(${
      (EXTERNAL_PREFIX + "nm:").length
    }));
  }
  return load.call(this, request, ...rest);
};`
    )

    const { inputs, externals, vendorRoots } = await bundle(root, ["dep"], {
      outfile,
      toKey: createPathKeys({
        appRoot: path.join(root, "app"),
        nodeModulesRoot,
      }),
    })
    const copied = vendorPackages(vendorRoots, outDir, console, nodeModulesRoot)

    expect(inputs.sort()).toEqual([
      "app/index.js",
      `${store("lib-a", "1.0.0")}/index.js`,
      `${store("lib-b", "1.0.0")}/index.js`,
    ])
    expect(externals).toEqual([
      `${EXTERNAL_PREFIX}nm:.pnpm/dep@1.0.0/node_modules/dep/index.js`,
      `${EXTERNAL_PREFIX}nm:.pnpm/dep@2.0.0/node_modules/dep/index.js`,
    ])
    expect([...copied.keys()].sort()).toEqual([
      ".pnpm/dep@1.0.0/node_modules/dep",
      ".pnpm/dep@2.0.0/node_modules/dep",
      ".pnpm/helper@1.0.0/node_modules/helper",
    ])
    expect(
      execFileSync("node", ["-r", loader, outfile], { stdio: "pipe" })
        .toString()
        .trim()
    ).toBe("dep 1.0.0,dep 2.0.0")
  })
})

describe("resolveExternalPackages", () => {
  const logger = { warn: jest.fn() }
  beforeEach(() => logger.warn.mockClear())

  it("resolves the roots of installed packages, imported by the app or not", () => {
    const root = createApp({
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
      "node_modules/@scope/other/package.json": pkg("@scope/other"),
      "node_modules/@scope/other/index.js": "",
    })
    const outDir = tmp()

    const { names, roots, notInProject } = resolveExternalPackages({
      names: ["dep", "@scope/other"],
      directory: root,
    })
    const copied = vendorPackages(roots, outDir)

    expect([...names]).toEqual(["pg", "dep", "@scope/other"])
    expect([...copied.keys()].sort()).toEqual(["@scope/other", "dep"])
    expect(notInProject.size).toBe(0)
  })

  it("keeps a package the project can't resolve, without a root", () => {
    const root = createApp({
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
    })

    const { names, roots, notInProject } = resolveExternalPackages({
      names: ["missing", "dep"],
      directory: root,
    })

    expect([...names]).toEqual(["pg", "missing", "dep"])
    expect(roots.size).toBe(1)
    expect([...notInProject]).toEqual(["missing"])
  })

  it("leaves out a package only a dependency can resolve (pnpm), and doesn't warn about it", async () => {
    // As pnpm installs it: the project can't resolve `dep`, the package that
    // depends on it can
    const root = createApp({
      "app/index.js": `require("lib")`,
      "node_modules/lib/package.json": pkg("lib"),
      "node_modules/lib/index.js": `require("dep")`,
      "node_modules/lib/node_modules/dep/package.json": pkg("dep"),
      "node_modules/lib/node_modules/dep/index.js": "",
    })

    const { names, notInProject } = resolveExternalPackages({
      names: ["dep", "missing"],
      directory: root,
    })
    const { inputs, vendorRoots } = await bundle(root, [...names])
    warnMissingExternalPackages({ notInProject, vendorRoots, logger })

    expect(inputs.sort()).toEqual(["app/index.js", "node_modules/lib/index.js"])
    expect([...vendorRoots]).toEqual([
      path.join(root, "node_modules/lib/node_modules/dep"),
    ])
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn.mock.calls[0][0]).toContain('"missing"')
  })

  it("always leaves pg out, and never warns about it", async () => {
    // pg as Medusa installs it under pnpm: only the package using it resolves it
    const root = createApp({
      "app/index.js": `require("lib")`,
      "node_modules/lib/package.json": pkg("lib"),
      "node_modules/lib/index.js": `require("pg")`,
      "node_modules/lib/node_modules/pg/package.json": pkg("pg"),
      "node_modules/lib/node_modules/pg/index.js": "",
    })

    const { names, notInProject } = resolveExternalPackages({
      names: [],
      directory: root,
    })
    const { inputs, vendorRoots } = await bundle(root, [...names])
    warnMissingExternalPackages({ notInProject, vendorRoots, logger })

    expect(inputs.sort()).toEqual(["app/index.js", "node_modules/lib/index.js"])
    expect([...vendorRoots]).toEqual([
      path.join(root, "node_modules/lib/node_modules/pg"),
    ])

    // A project without pg
    warnMissingExternalPackages({
      ...resolveExternalPackages({ names: [], directory: tmp() }),
      vendorRoots: new Set(),
      logger,
    })
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it.each(["./dep", "/abs/dep", "dep/lib/util", "@scope", "..", "dep*", ""])(
    "throws for %p, which is not a package name",
    (name) => {
      expect(() =>
        resolveExternalPackages({ names: [name], directory: tmp() })
      ).toThrow(`Invalid entry in bundle.external: ${JSON.stringify(name)}`)
    }
  )
})

describe("createRegistrable", () => {
  it("leaves out the files of a package bundle.external names", () => {
    const root = createApp({
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
      "node_modules/dep/lib/package.json": "{}",
      "node_modules/dep/lib/util.js": "",
      "node_modules/plain/package.json": pkg("plain"),
      "node_modules/plain/index.js": "",
    })
    const registrable = createRegistrable({
      unusedModules: {},
      bundleDir: "/bundle/",
      external: new Set(["dep"]),
    })

    expect(registrable(path.join(root, "node_modules/dep/index.js"))).toBe(
      false
    )
    expect(registrable(path.join(root, "node_modules/dep/lib/util.js"))).toBe(
      false
    )
    expect(registrable(path.join(root, "node_modules/plain/index.js"))).toBe(
      true
    )
  })
})
