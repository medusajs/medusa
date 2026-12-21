import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { EXTERNAL_PREFIX } from "../constants"
import { createTransforms } from "../transforms"

/**
 * An app whose compiled files import what the build has to tell apart:
 * files and folders it compiles in, and what stays a require at run time.
 */
function createApp(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-resolve-")))
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  return root
}

async function bundle(root: string, entry = "app/index.js") {
  const esbuild = require("esbuild")
  const outDir = path.join(root, "app")
  const transform = createTransforms({
    outDir,
    entryFile: path.join(root, "__entry.js"),
    toKey: (file) => file,
    isBuildOnlyCommand: () => false,
  })
  const resolved: string[] = []
  const result = await esbuild.build({
    entryPoints: [path.join(root, entry)],
    bundle: true,
    write: false,
    metafile: true,
    platform: "node",
    format: "cjs",
    logLevel: "silent",
    plugins: [
      {
        // Imports the plugin asks esbuild to resolve come back through here
        name: "count",
        setup(build: any) {
          build.onResolve({ filter: /.*/ }, (args: any) => {
            if (args.pluginData?.skip) {
              resolved.push(args.path)
            }
            return undefined
          })
        },
      },
      transform.externals(),
    ],
  })
  const inputs = Object.keys(result.metafile.inputs).map((input) =>
    path.relative(root, path.resolve(input))
  )
  const externals = Object.values<any>(result.metafile.inputs)
    .flatMap((input) => input.imports)
    .filter((imported) => imported.external)
    .map((imported) => imported.path)
  return {
    inputs,
    externals,
    resolved,
    vendorRoots: transform.vendorRoots,
    code: result.outputFiles[0].text,
  }
}

const pkg = (name: string, extra = {}) =>
  JSON.stringify({ name, main: "index.js", ...extra })

describe("the build's import resolution", () => {
  it.each(["tsx", "jsx"])(
    "uses the workspace package's JSX runtime for .%s exports",
    async (extension) => {
      const root = createApp({
        "app/index.js": `module.exports = require("email")`,
        "email/package.json": pkg("email", { exports: `./index.${extension}` }),
        "email/tsconfig.json": JSON.stringify({
          compilerOptions: { jsx: "react-jsx", jsxImportSource: "custom" },
        }),
        [`email/index.${extension}`]: `module.exports = <p>Hello</p>`,
        "node_modules/custom/jsx-runtime.js": `exports.jsx = (tag, props) => props.children`,
      })
      symlinkSync(
        path.join(root, "email"),
        path.join(root, "node_modules/email"),
        "junction"
      )

      const { code } = await bundle(root)
      const output = { exports: {} }
      new Function("module", code)(output)
      expect(output.exports).toBe("Hello")
    }
  )

  it("compiles in files and folders imported by path without asking esbuild to resolve them", async () => {
    const root = createApp({
      "app/index.js": `require("./file"); require("./file.js"); require("./folder"); require("./data.json"); require("../app/typed");`,
      "app/file.js": "",
      "app/folder/index.js": "",
      "app/data.json": "{}",
      "app/typed.ts": "",
    })

    const { inputs, externals, resolved } = await bundle(root)

    expect(inputs.sort()).toEqual([
      "app/data.json",
      "app/file.js",
      "app/folder/index.js",
      "app/index.js",
      "app/typed.ts",
    ])
    expect(externals).toEqual([])
    expect(resolved).toEqual([])
  })

  it("compiles in a file whose path has a folder named *", async () => {
    const root = createApp({
      "app/api/*/route.js": `require("./helper"); require("../../shared");`,
      "app/api/*/helper.js": "",
      "app/shared.js": "",
    })
    writeFileSync(
      path.join(root, "app/index.js"),
      `require(${JSON.stringify(path.join(root, "app/api/*/route.js"))});`
    )

    const { inputs, externals } = await bundle(root)

    expect(inputs.sort()).toEqual([
      "app/api/*/helper.js",
      "app/api/*/route.js",
      "app/index.js",
      "app/shared.js",
    ])
    expect(externals).toEqual([])
  })

  it("leaves what can't be compiled in as a require", async () => {
    const root = createApp({
      "app/index.js": `require("./missing"); require("./page.html"); require("./styles"); require("not-installed"); require("fs"); require("node:path"); require("./addon.node");`,
      "app/page.html": "",
      "app/styles.css": "",
    })

    const { inputs, externals } = await bundle(root)

    expect(inputs).toEqual(["app/index.js"])
    expect(externals.sort()).toEqual([
      "./addon.node",
      "./missing",
      "./page.html",
      "./styles",
      "fs",
      "node:path",
      "not-installed",
    ])
  })

  it("lets esbuild resolve what a path alone doesn't decide", async () => {
    const root = createApp({
      // A folder that is a package, and a file next to a folder of its name
      "app/index.js": `require("./nested"); require("./both"); require("./slash/");`,
      "app/nested/package.json": JSON.stringify({ main: "main.js" }),
      "app/nested/main.js": "",
      "app/both.js": "",
      "app/both/index.js": "",
      "app/slash.js": "",
      "app/slash/index.js": "",
    })

    const { inputs, resolved } = await bundle(root)

    expect(inputs.sort()).toEqual([
      "app/both.js",
      "app/index.js",
      "app/nested/main.js",
      "app/slash/index.js",
    ])
    expect(resolved.sort()).toEqual(["./nested", "./slash/"])
  })

  it("resolves a package once for every folder that finds it in the same place", async () => {
    const root = createApp({
      "app/index.js": `require("dep"); require("./a/one"); require("./a/b/two");`,
      "app/a/one.js": `require("dep")`,
      "app/a/b/two.js": `require("dep"); require("dep/other")`,
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
      "node_modules/dep/other.js": "",
    })

    const { inputs, resolved } = await bundle(root)

    expect(inputs).toContain("node_modules/dep/index.js")
    expect(inputs).toContain("node_modules/dep/other.js")
    expect(resolved.sort()).toEqual(["dep", "dep/other"])
  })

  it("resolves a package again below a folder with its own node_modules", async () => {
    const root = createApp({
      "app/index.js": `require("dep"); require("./plugin/index");`,
      "app/plugin/index.js": `require("dep")`,
      "app/plugin/node_modules/dep/package.json": pkg("dep"),
      "app/plugin/node_modules/dep/index.js": "",
      "node_modules/dep/package.json": pkg("dep"),
      "node_modules/dep/index.js": "",
    })

    const { inputs } = await bundle(root)

    expect(inputs).toContain("node_modules/dep/index.js")
    expect(inputs).toContain("app/plugin/node_modules/dep/index.js")
  })

  it("keeps build tooling and packages with native addons out of the bundle", async () => {
    const root = createApp({
      "app/index.js": `require("vite"); require("native"); require("../node_modules/native/lib/util.js"); require("../node_modules/vite/index.js");`,
      "node_modules/vite/package.json": pkg("vite"),
      "node_modules/vite/index.js": "",
      "node_modules/native/package.json": pkg("native"),
      "node_modules/native/index.js": "",
      "node_modules/native/lib/util.js": "",
      "node_modules/native/build/Release/addon.node": "",
      // A dependency's addon isn't the package's own
      "node_modules/plain/package.json": pkg("plain"),
      "node_modules/plain/index.js": "",
      "node_modules/plain/node_modules/other/addon.node": "",
      "app/uses-plain.js": `require("plain")`,
    })

    const { inputs, externals, vendorRoots } = await bundle(root)
    const plain = await bundle(root, "app/uses-plain.js")

    expect(inputs).toEqual(["app/index.js"])
    expect(externals.sort()).toEqual([
      "../node_modules/vite/index.js",
      `${EXTERNAL_PREFIX}nm:native/index.js`,
      `${EXTERNAL_PREFIX}nm:native/lib/util.js`,
      "vite",
    ])
    expect([...vendorRoots]).toEqual([path.join(root, "node_modules/native")])
    expect(plain.inputs).toContain("node_modules/plain/index.js")
    expect([...plain.vendorRoots]).toEqual([])
  })

  it("compiles in the CSS tooling an app uses at run time", async () => {
    const root = createApp({
      "app/index.js": `require("tailwindcss"); require("sanitizer"); require("@tailwindcss/vite");`,
      "node_modules/tailwindcss/package.json": pkg("tailwindcss"),
      "node_modules/tailwindcss/index.js": `require("postcss")`,
      "node_modules/postcss/package.json": pkg("postcss"),
      "node_modules/postcss/index.js": "",
      "node_modules/sanitizer/package.json": pkg("sanitizer"),
      "node_modules/sanitizer/index.js": `require("postcss")`,
      "node_modules/@tailwindcss/vite/package.json": pkg("@tailwindcss/vite"),
      "node_modules/@tailwindcss/vite/index.js": `require("vite")`,
    })

    const { inputs, externals } = await bundle(root)

    expect(inputs.sort()).toEqual([
      "app/index.js",
      "node_modules/postcss/index.js",
      "node_modules/sanitizer/index.js",
      "node_modules/tailwindcss/index.js",
    ])
    expect(externals).toEqual(["@tailwindcss/vite"])
  })

  it("asks esbuild to resolve the imports of an ES module package", async () => {
    const root = createApp({
      "app/index.js": `require("esm")`,
      "node_modules/esm/package.json": pkg("esm", { type: "module" }),
      "node_modules/esm/index.js": `import "./other.js"`,
      "node_modules/esm/other.js": "",
    })

    const { inputs, resolved } = await bundle(root)

    expect(inputs).toContain("node_modules/esm/other.js")
    expect(resolved.sort()).toEqual(["./other.js", "esm"])
  })
})
