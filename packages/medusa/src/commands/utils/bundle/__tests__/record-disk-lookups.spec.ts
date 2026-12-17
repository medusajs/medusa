import { spawnSync } from "child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"

// Exercise Node's real module loader in an isolated collection process.
function collect(script: string, strict?: string) {
  const cwd = mkdtempSync(path.join(tmpdir(), "medusa-lookups-"))
  try {
    for (const name of ["first", "second"]) {
      const dir = path.join(cwd, name, "node_modules", "shared")
      mkdirSync(dir, { recursive: true })
      writeFileSync(path.join(dir, "index.js"), "")
    }
    return spawnSync(
      process.execPath,
      [
        "-r",
        require.resolve("ts-node/register/transpile-only"),
        "-r",
        require.resolve("../record-disk-lookups"),
        "-e",
        `
          const local = name => require("module").createRequire(
            require("path").resolve(name, "caller.js")
          )
          const first = local("first"), second = local("second")
          ${script}
          global.__MEDUSA_DISK_LOOKUPS__.validate()
          console.log(global.__MEDUSA_DISK_LOOKUPS__.resolutions.shared)
          process.exit(0)
        `,
      ],
      {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
          MEDUSA_BUNDLE_STRICT: strict,
          TS_NODE_PROJECT: path.resolve(
            __dirname,
            "../../../../../tsconfig.json"
          ),
        },
      }
    )
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

describe("recordDiskLookups", () => {
  const conflict = `
    first.resolve("shared")
    for (let i = 0; i < 10; i++) {
      try { second.resolve("shared") } catch {}
    }
  `

  it.each([undefined, "1"])(
    "keeps the first result with strict=%s",
    (strict) => {
      const result = collect(conflict, strict)
      expect(result.status).toBe(0)
      expect(result.stdout).toContain(
        path.join("first", "node_modules", "shared")
      )
    }
  )

  it("fails once even when the caller catches lookup errors", () => {
    const result = collect(conflict, "true")
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/ambiguous require\.resolve\("shared"\)/)
    for (const name of ["first", "second"]) {
      expect(result.stderr).toContain(path.join(name, "caller.js"))
      expect(result.stderr).toContain(path.join(name, "node_modules", "shared"))
    }
  })

  it("allows duplicate static imports and repeated matching lookups", () => {
    const result = collect(
      `
      first("shared")
      second("shared")
      first.resolve("shared")
      first.resolve("shared")
    `,
      "true"
    )
    expect(result.status).toBe(0)
  })

  it("detects an explicit lookup shadowed by a static import", () => {
    const result = collect(
      `
      first("shared")
      require.resolve("shared", { paths: [require("path").resolve("second")] })
    `,
      "true"
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/ambiguous require\.resolve\("shared"\)/)
  })
})
