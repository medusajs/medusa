import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { pathToFileURL } from "url"
import { createTransforms, warnEmptyImportMeta } from "../transforms"

function createApp(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-meta-")))
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  return root
}

async function bundle(root: string) {
  const esbuild = require("esbuild")
  const transform = createTransforms({
    outDir: path.join(root, "app"),
    entryFile: path.join(root, "__entry.js"),
    toKey: (file) => file,
    isBuildOnlyCommand: () => false,
  })
  const result = await esbuild.build({
    entryPoints: [path.join(root, "app/index.js")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    logLevel: "silent",
    plugins: [transform.externals(), transform.sources],
  })
  return {
    code: result.outputFiles[0].text as string,
    warnings: result.warnings as any[],
  }
}

function run(code: string) {
  const module = { exports: {} as any }
  const previous = (globalThis as any).__medusaKeyToPath
  ;(globalThis as any).__medusaKeyToPath = (key: string) => key
  ;(globalThis as any).__medusaRequireFrom = () => require
  try {
    new Function("module", "exports", "require", code)(
      module,
      module.exports,
      require
    )
  } finally {
    ;(globalThis as any).__medusaKeyToPath = previous
    delete (globalThis as any).__medusaRequireFrom
    delete (globalThis as any).__MEDUSA_FILE_STACK__
  }
  return module.exports
}

describe("import.meta in bundled ES modules", () => {
  it("resolves url, filename and dirname from the file's own location", async () => {
    const root = createApp({
      "app/index.js": `module.exports = require("esm-pkg")`,
      "node_modules/esm-pkg/package.json": JSON.stringify({
        name: "esm-pkg",
        type: "module",
        main: "index.js",
      }),
      "node_modules/esm-pkg/index.js": `
import { fileURLToPath } from "node:url"
import path from "node:path"
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
export const file = __filename
export const dir = __dirname
export const metaDir = import.meta.dirname
export const metaFile = import.meta.filename
export const url = import.meta.url
`,
    })
    const file = path.join(root, "node_modules/esm-pkg/index.js")

    const { code, warnings } = await bundle(root)
    const exported = run(code)

    expect(code).not.toContain("import.meta")
    expect(warnings.filter((w) => w.id === "empty-import-meta")).toEqual([])
    expect(exported.file).toBe(file)
    expect(exported.dir).toBe(path.dirname(file))
    expect(exported.metaFile).toBe(file)
    expect(exported.metaDir).toBe(path.dirname(file))
    expect(exported.url).toBe(pathToFileURL(file).href)
  })

  it("leaves import.meta.resolve for the build to warn about", async () => {
    const root = createApp({
      "app/index.js": `module.exports = require("./esm.mjs")`,
      "app/esm.mjs": `export const r = import.meta.resolve("x")`,
    })

    const { warnings } = await bundle(root)

    const logger = { warn: jest.fn() }
    warnEmptyImportMeta(warnings, logger)

    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn.mock.calls[0][0]).toMatch(/esm\.mjs.*import\.meta/)
  })
})
