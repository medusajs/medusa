import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import type { BundleAnalysis } from "../analysis"
import {
  explainBundle,
  formatExplanation,
  formatSummary,
  packageOfKey,
  readBundleAnalysis,
  summarizeBundle,
} from "../analyze"
import { ANALYSIS_FILE_NAME } from "../constants"

/**
 * app:index.js -> app:routes/a.js -> nm:@scope/lib/index.js -> nm:deep/index.js
 * app:index.js -> nm:deep/index.js (through deep's second file)
 * nm:@medusajs/medusa/dist/a.js (a root of a package) -> nm:deep/index.js
 */
const analysis: BundleAnalysis = {
  version: 1,
  bytes: 5000,
  modules: [
    { key: "app:index.js", bytes: 100, imports: [1, 3], root: true },
    { key: "app:routes/a.js", bytes: 200, imports: [2], externals: [0] },
    { key: "nm:@scope/lib/index.js", bytes: 1000, imports: [4] },
    { key: "nm:@scope/lib/other.js", bytes: 500, imports: [4], root: true },
    { key: "nm:deep/index.js", bytes: 3000, externals: [1, 2, 3] },
    {
      key: "nm:@medusajs/medusa/dist/a.js",
      bytes: 200,
      imports: [4],
      root: true,
      externals: [1],
    },
  ],
  externals: [
    { request: "missing", status: "not-installed" },
    {
      request: "page/x.html",
      status: "not-copied",
      resolved: "nm:page/x.html",
    },
    { request: "vite", status: "tooling" },
    { request: "driver", status: "optional" },
  ],
  copied: [
    { name: "small", files: 1, bytes: 10 },
    { name: "big", files: 9, bytes: 9000 },
  ],
  leftOut: ["@medusajs/medusa/b"],
  embedded: { files: 3, bytes: 1500 },
}

describe("packageOfKey", () => {
  it("names the package of an installed file, scoped names kept", () => {
    expect(packageOfKey("nm:lodash/index.js")).toBe("lodash")
    expect(packageOfKey("nm:@scope/lib/dist/index.js")).toBe("@scope/lib")
  })

  it("uses the last node_modules folder", () => {
    expect(packageOfKey("nm:a/node_modules/b/index.js")).toBe("b")
    expect(
      packageOfKey("nm:.pnpm/a@1/node_modules/@scope/a/dist/index.js")
    ).toBe("@scope/a")
  })

  it("calls the application's own files (app)", () => {
    expect(packageOfKey("app:src/api/route.js")).toBe("(app)")
  })
})

describe("readBundleAnalysis", () => {
  const outDir = () =>
    realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-analyze-")))

  it("reads the file the build wrote", () => {
    const dir = outDir()
    writeFileSync(path.join(dir, ANALYSIS_FILE_NAME), JSON.stringify(analysis))

    expect(readBundleAnalysis(dir)).toEqual(analysis)
  })

  it("says to build when the file is missing", () => {
    expect(() => readBundleAnalysis(outDir())).toThrow("medusa build --bundle")
  })

  it("rejects another version", () => {
    const dir = outDir()
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      path.join(dir, ANALYSIS_FILE_NAME),
      JSON.stringify({ ...analysis, version: 2 })
    )

    expect(() => readBundleAnalysis(dir)).toThrow("version 2")
  })
})

describe("summarizeBundle", () => {
  it("lists everything with a limit of 0", () => {
    const summary = summarizeBundle(analysis, { limit: 0 })

    expect(summary.packages).toHaveLength(4)
    expect(summary.morePackages.count).toBe(0)
    expect(summary.copied).toHaveLength(2)
    expect(summary.moreCopied.count).toBe(0)
  })

  it("lists the largest packages and counts the rest", () => {
    const summary = summarizeBundle(analysis, { limit: 2 })

    expect(summary.bytes).toBe(5000)
    expect(summary.modules).toBe(6)
    expect(summary.packages).toEqual([
      { name: "deep", bytes: 3000, modules: 1 },
      { name: "@scope/lib", bytes: 1500, modules: 2 },
    ])
    expect(summary.morePackages).toEqual({ count: 2, bytes: 500, modules: 3 })
  })

  it("groups externals by status and says who requires the missing ones", () => {
    const { externals } = summarizeBundle(analysis, { limit: 20 })

    expect(externals.map(({ status, count }) => [status, count])).toEqual([
      ["not-installed", 1],
      ["not-copied", 1],
      ["tooling", 1],
      ["optional", 1],
    ])
    expect(externals[0].entries).toEqual([
      { request: "missing", requiredBy: ["(app)"] },
    ])
    expect(externals[1].entries).toEqual([
      {
        request: "page/x.html",
        resolved: "nm:page/x.html",
        requiredBy: ["@medusajs/medusa", "deep"],
      },
    ])
    // An app can need what the build leaves out as tooling
    expect(externals[2].entries).toEqual([
      { request: "vite", requiredBy: ["deep"] },
    ])
    // Not a problem: no list of who requires it
    expect(externals[3].entries).toEqual([{ request: "driver" }])
  })

  it("lists the copied packages by size, with the left out and embedded", () => {
    const summary = summarizeBundle(analysis, { limit: 1 })

    expect(summary.copied).toEqual([{ name: "big", files: 9, bytes: 9000 }])
    expect(summary.moreCopied).toEqual({ count: 1, files: 1, bytes: 10 })
    expect(summary.leftOut).toEqual(["@medusajs/medusa/b"])
    expect(summary.embedded).toEqual({ files: 3, bytes: 1500 })
  })

  it("prints plain text with sizes", () => {
    const text = formatSummary(summarizeBundle(analysis, { limit: 20 }))

    expect(text).toContain("Bundle: 5.0 KB, 6 modules")
    expect(text).toMatch(/deep\s+3\.0 KB\s+1 module/)
    expect(text).toContain("not-installed (1 request): not installed when")
    expect(text).toContain("missing, required by (app)")
    expect(text).toContain("tooling (1 request): build tooling, left out")
    expect(text).toContain("@medusajs/medusa/b")
    expect(text).not.toMatch(/[^\x00-\x7F]/)
  })
})

describe("explainBundle", () => {
  it("says when a module entry was left out of the bundle", () => {
    const exact = explainBundle(analysis, "@medusajs/medusa/b")
    const partial = explainBundle(analysis, "medusa/b")

    expect(exact.found).toBe(true)
    expect(exact.bundled).toBe(false)
    expect(exact.leftOut).toEqual(["@medusajs/medusa/b"])
    expect(partial.leftOut).toEqual(["@medusajs/medusa/b"])
    expect(formatExplanation(exact)).toContain(
      "Left out of the bundle, because the configuration the build saw did not enable it:\n  @medusajs/medusa/b"
    )
    expect(explainBundle(analysis, "deep").leftOut).toEqual([])
  })

  it("finds the shortest chains to a package, from the app first", () => {
    const explanation = explainBundle(analysis, "deep")

    expect(explanation.found).toBe(true)
    expect(explanation.bundled).toBe(true)
    expect(explanation.package).toBe("deep")
    expect(explanation.modules).toEqual({
      count: 1,
      bytes: 3000,
      keys: ["nm:deep/index.js"],
    })
    expect(explanation.chains).toEqual([
      ["app:index.js", "nm:@scope/lib/other.js", "nm:deep/index.js"],
      ["nm:@scope/lib/other.js", "nm:deep/index.js"],
      ["nm:@medusajs/medusa/dist/a.js", "nm:deep/index.js"],
    ])
  })

  it("ends a chain at the first file of the package, and doesn't start in it", () => {
    const { chains } = explainBundle(analysis, "@scope/lib")

    // lib/other.js is a root of the package itself, and lib/index.js is
    // behind it: the app reaches the package through its first file
    expect(chains).toEqual([["app:index.js", "nm:@scope/lib/other.js"]])
  })

  it("matches part of a file's key", () => {
    const explanation = explainBundle(analysis, "routes/a")

    expect(explanation.package).toBeUndefined()
    expect(explanation.modules.keys).toEqual(["app:routes/a.js"])
    expect(explanation.chains).toEqual([["app:index.js", "app:routes/a.js"]])
  })

  it("starts at a root that is the match when nothing else reaches it", () => {
    expect(explainBundle(analysis, "app:index.js").chains).toEqual([
      ["app:index.js"],
    ])
  })

  it("lists the matching requests left to run time, and who requires them", () => {
    const explanation = explainBundle(analysis, "page")

    expect(explanation.found).toBe(true)
    expect(explanation.bundled).toBe(false)
    expect(explanation.chains).toEqual([])
    expect(explanation.externals).toEqual([
      {
        request: "page/x.html",
        status: "not-copied",
        resolved: "nm:page/x.html",
        importedBy: ["nm:deep/index.js", "nm:@medusajs/medusa/dist/a.js"],
        total: 2,
      },
    ])
  })

  it("limits the chains and importers it lists", () => {
    const many: BundleAnalysis = {
      ...analysis,
      modules: [
        {
          key: "app:index.js",
          bytes: 1,
          root: true,
          imports: Array.from({ length: 8 }, (_, i) => i + 1),
        },
        ...Array.from({ length: 8 }, (_, i) => ({
          key: `nm:big/f${i}.js`,
          bytes: 1,
          externals: [0],
        })),
      ],
      externals: [{ request: "missing", status: "not-installed" as const }],
    }

    const explanation = explainBundle(many, "big")
    const external = explainBundle(many, "missing").externals[0]

    expect(explanation.modules.count).toBe(8)
    expect(explanation.modules.keys).toHaveLength(8)
    expect(explanation.chains).toHaveLength(5)
    expect(external.importedBy).toHaveLength(8)
    expect(external.total).toBe(8)
  })

  it("says when nothing matches", () => {
    const explanation = explainBundle(analysis, "nonexistent")

    expect(explanation.found).toBe(false)
    expect(explanation.bundled).toBe(false)
    expect(formatExplanation(explanation)).toContain(
      'Nothing in the bundle matches "nonexistent"'
    )
  })

  it("prints the chains and the externals as plain text", () => {
    const text = formatExplanation(explainBundle(analysis, "deep"))

    expect(text).toContain("deep is bundled: 1 module, 3.0 KB")
    expect(text).toContain("1. app:index.js")
    expect(text).toContain("-> deep/index.js")
    expect(formatExplanation(explainBundle(analysis, "page"))).toContain(
      "page/x.html: not-copied (installed, but not in"
    )
    expect(text).not.toMatch(/[^\x00-\x7F]/)
  })
})
