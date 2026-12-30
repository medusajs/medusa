import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { BUILD_TOOLING, scanDirectory } from "../selection"

describe("BUILD_TOOLING", () => {
  it("matches compilers and bundlers", () => {
    for (const name of [
      "esbuild",
      "vite",
      "typescript",
      "ts-node",
      "tsconfig-paths",
      "tsconfig-paths/register",
      "@swc/core",
      "@swc/core-linux-x64-gnu",
      "@swc/jest",
      "@esbuild/linux-x64",
    ]) {
      expect(BUILD_TOOLING.test(name)).toBe(true)
    }
  })

  it("doesn't match what compiled code requires at run time", () => {
    for (const name of [
      "@swc/helpers",
      "@swc/counter",
      "esbuild-wasm-loader",
    ]) {
      expect(BUILD_TOOLING.test(name)).toBe(false)
    }
  })

  it("matches the Tailwind plugin of the admin build, not what an app can use at run time", () => {
    expect(BUILD_TOOLING.test("@tailwindcss/vite")).toBe(true)
    for (const name of [
      "tailwindcss",
      "tailwindcss/plugin",
      "postcss",
      "autoprefixer",
      "lightningcss",
      "jiti",
      "@tailwindcss/typography",
      "@tailwindcss/node",
    ]) {
      expect(BUILD_TOOLING.test(name)).toBe(false)
    }
  })
})

describe("scanDirectory", () => {
  it("finds everything a plugin's folder holds but its admin extensions", () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-scan-")))
    const pluginDir = path.join(
      root,
      "node_modules/some-plugin/.medusa/server/src"
    )
    const write = (file: string) => {
      mkdirSync(path.dirname(path.join(pluginDir, file)), { recursive: true })
      writeFileSync(path.join(pluginDir, file), "")
    }
    write("jobs/sync.js")
    write("migration-scripts/seed.js")
    write("api/store/things/route.js")
    write("admin/index.js")
    write("modules/thing/__tests__/thing.spec.js")

    const found: string[] = []
    scanDirectory(pluginDir, (file) => found.push(file))
    const files = found
      .filter((file) => file.endsWith(".js"))
      .map((file) => path.relative(pluginDir, file))
      .sort()

    expect(files).toEqual([
      "api/store/things/route.js",
      "jobs/sync.js",
      "migration-scripts/seed.js",
    ])
  })

  it("leaves out a folder named like a file", () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-scan-")))
    const routeDir = path.join(root, "api/widget.js")
    mkdirSync(routeDir, { recursive: true })
    writeFileSync(path.join(routeDir, "route.js"), "")
    mkdirSync(path.join(root, "data.json"))

    const found: string[] = []
    scanDirectory(root, (file) => found.push(file))

    expect(found).toContain(path.join(routeDir, "route.js"))
    expect(found).not.toContain(routeDir)
    expect(found).not.toContain(path.join(root, "data.json"))
  })

  it("leaves out what a previous build wrote next to the bundle", () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-scan-")))
    for (const file of [
      "index.js",
      "data.json",
      "medusa-bundle.js",
      "medusa-bundle.main.js",
      "medusa-bundle.packages.json",
      "medusa-bundle.analysis.json",
    ]) {
      writeFileSync(path.join(root, file), "{}")
    }

    const found: string[] = []
    scanDirectory(root, (file) => found.push(path.relative(root, file)))

    expect(found.sort()).toEqual(["data.json", "index.js"])
  })
})
