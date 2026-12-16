import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { ignoreProjectTsconfig } from "../tsconfig"

/**
 * A project whose tsconfig maps `#lib/*` to its TypeScript source and whose
 * package.json maps it to the compiled files, as the compiled output is
 * resolved at run time.
 */
function createProject() {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), "medusa-tsconfig-"))
  )
  const outDir = path.join(root, ".medusa/server")
  const write = (file: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { paths: { "#lib/*": ["./src/lib/*"] } },
    })
  )
  write("src/lib/value.ts", `export const value: string = "from source"`)
  const pkg = JSON.stringify({ imports: { "#lib/*": "./src/lib/*.js" } })
  write(".medusa/server/package.json", pkg)
  write(".medusa/server/src/lib/value.js", `exports.value = "compiled"`)
  write(
    ".medusa/server/src/entry.js",
    `module.exports = [require("#lib/value").value, require("./lib/value").value]`
  )
  return { root, outDir }
}

async function bundle(outDir: string) {
  const result = await require("esbuild").build({
    entryPoints: [path.join(outDir, "src/entry.js")],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    metafile: true,
    logLevel: "silent",
  })
  return Object.keys(result.metafile.inputs).map((input) =>
    path.basename(input)
  )
}

describe("ignoreProjectTsconfig", () => {
  it("keeps the project's paths from resolving compiled files to their source", async () => {
    const { outDir } = createProject()

    // What esbuild does on its own: the same file twice, compiled and source
    expect(await bundle(outDir)).toEqual(
      expect.arrayContaining(["value.ts", "value.js"])
    )

    const restore = ignoreProjectTsconfig(outDir)
    const inputs = await bundle(outDir)
    restore()

    expect(inputs).toContain("value.js")
    expect(inputs).not.toContain("value.ts")
    expect(existsSync(path.join(outDir, "tsconfig.json"))).toBe(false)
  })

  it("leaves a tsconfig.json the output already has", () => {
    const { outDir } = createProject()
    const file = path.join(outDir, "tsconfig.json")
    writeFileSync(file, `{"compilerOptions":{}}`)

    ignoreProjectTsconfig(outDir)()

    expect(readFileSync(file, "utf8")).toBe(`{"compilerOptions":{}}`)
  })
})
