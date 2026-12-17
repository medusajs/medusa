import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { vendorPackages } from "../trace"

describe("vendorPackages", () => {
  let project: string
  let outDir: string

  beforeEach(() => {
    jest.replaceProperty(process, "env", { ...process.env })
    delete process.env.MEDUSA_BUNDLE_STRICT
    project = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-vendor-")))
    outDir = path.join(project, "out")
  })

  afterEach(() => {
    jest.restoreAllMocks()
    rmSync(project, { recursive: true, force: true })
  })

  function install(
    dir: string,
    name: string,
    dependencies = {},
    version = "1.0.0"
  ) {
    const root = path.join(project, dir)
    mkdirSync(root, { recursive: true })
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name, version, dependencies })
    )
    return root
  }

  it("keeps the first copy encountered by default", () => {
    const a = install("a", "dep")
    const b = install("b", "dep")
    writeFileSync(path.join(a, "source"), "a")
    writeFileSync(path.join(b, "source"), "b")

    expect(vendorPackages([a, b], outDir).get("dep")).toBe(b)
    const source = path.join(outDir, "node_modules/dep/source")
    expect(readFileSync(source, "utf8")).toBe("b")
  })

  it("opts into strict mode with MEDUSA_BUNDLE_STRICT=true", () => {
    const roots = [install("a", "dep"), install("b", "dep")]
    process.env.MEDUSA_BUNDLE_STRICT = "true"

    expect(() => vendorPackages(roots, outDir)).toThrow(/Cannot vendor "dep"/)
  })

  it("rejects distinct roots even at the same version in strict mode", () => {
    const a = install("a", "@scope/dep")
    const b = install("b", "@scope/dep")

    expect(() => vendorPackages([a, b], outDir, true)).toThrow(
      `Cannot vendor "@scope/dep": both "${b}" and "${a}"`
    )
  })

  it("checks transitive dependencies in strict mode", () => {
    const a = install("a", "a", { dep: "*" })
    const b = install("b", "b", { dep: "*" })
    install("a/node_modules/dep", "dep")
    install("b/node_modules/dep", "dep", {}, "2.0.0")

    expect(() => vendorPackages([a, b], outDir, true)).toThrow(
      /Cannot vendor "dep".*node_modules\/dep.*\nVersions: 2\.0\.0 and 1\.0\.0.*deduplicate/
    )
  })

  it("accepts symlinks to the same physical root in strict mode", () => {
    const root = install("dep", "dep")
    const link = path.join(project, "link")
    symlinkSync(root, link, "junction")

    expect(vendorPackages([root, link], outDir, true)).toEqual(
      new Map([["dep", root]])
    )
  })
})
