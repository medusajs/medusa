import { spawnSync } from "child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"

// Exercise Node's real module loader in an isolated collection process.
function collect(script: string) {
  const cwd = mkdtempSync(path.join(tmpdir(), "medusa-lookups-"))
  try {
    for (const name of ["first", "second"]) {
      const dir = path.join(cwd, name, "node_modules", "shared")
      mkdirSync(dir, { recursive: true })
      writeFileSync(path.join(dir, "index.js"), "")
      writeFileSync(path.join(dir, "order.html"), name)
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
          global.__MEDUSA_DISK_LOOKUPS__.warnOnConflicts()
          console.log(global.__MEDUSA_DISK_LOOKUPS__.resolutions.shared)
          process.exit(0)
        `,
      ],
      {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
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

  it("warns once for repeated lookups and keeps the first result", () => {
    const result = collect(conflict)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(
      path.join("first", "node_modules", "shared")
    )
    expect(
      result.stderr.match(/ambiguous require\.resolve\("shared"\)/g)
    ).toHaveLength(1)
    for (const name of ["first", "second"]) {
      expect(result.stderr).toContain(path.join(name, "caller.js"))
      expect(result.stderr).toContain(path.join(name, "node_modules", "shared"))
    }
  })

  it("reports distinct specifiers including package assets", () => {
    const result = collect(`
      ${conflict}
      first.resolve("shared/order.html")
      second.resolve("shared/order.html")
    `)
    expect(result.status).toBe(0)
    expect(result.stderr).toMatch(/ambiguous require\.resolve\("shared"\)/)
    expect(result.stderr).toMatch(
      /ambiguous require\.resolve\("shared\/order\.html"\)/
    )
  })

  it("allows duplicate static imports and repeated matching lookups", () => {
    const result = collect(
      `
      first("shared")
      second("shared")
      first.resolve("shared")
      first.resolve("shared")
    `
    )
    expect(result.status).toBe(0)
    expect(result.stderr).not.toContain("ambiguous require.resolve")
  })

  it("detects an explicit lookup shadowed by a static import", () => {
    const result = collect(
      `
      first("shared")
      require.resolve("shared", { paths: [require("path").resolve("second")] })
    `
    )
    expect(result.status).toBe(0)
    expect(result.stderr).toMatch(/ambiguous require\.resolve\("shared"\)/)
  })
})
