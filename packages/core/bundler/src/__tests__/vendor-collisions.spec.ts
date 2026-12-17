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
    project = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-vendor-")))
    outDir = path.join(project, "out")
  })

  afterEach(() => {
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

  it("warns once for a distinct copy at the same version and keeps the first", () => {
    const warn = jest.fn()
    const a = install("a", "dep")
    const b = install("b", "dep")
    writeFileSync(path.join(a, "source"), "a")
    writeFileSync(path.join(b, "source"), "b")

    expect(vendorPackages([a, a, b], outDir, { warn }).get("dep")).toBe(b)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`Keeping "${b}" instead of "${a}"`)
    )
    const source = path.join(outDir, "node_modules/dep/source")
    expect(readFileSync(source, "utf8")).toBe("b")
  })

  it("does not let an unversioned first copy hide a later conflict", () => {
    const warn = jest.fn()
    const a = install("a", "dep")
    const b = install("b", "dep", {}, "2.0.0")
    const c = install("c", "dep", {}, "")
    expect(() => vendorPackages([a, b, c], outDir, { warn })).toThrow(
      /Cannot vendor "dep"/
    )
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("rejects different versions targeting one scoped destination", () => {
    const a = install("a", "@scope/dep")
    const b = install("b", "@scope/dep", {}, "2.0.0")

    expect(() => vendorPackages([a, b], outDir)).toThrow(
      `Cannot vendor "@scope/dep": 2.0.0 at "${b}" and 1.0.0 at "${a}"`
    )
  })

  it("checks transitive dependencies", () => {
    const a = install("a", "a", { dep: "*" })
    const b = install("b", "b", { dep: "*" })
    install("a/node_modules/dep", "dep")
    install("b/node_modules/dep", "dep", {}, "2.0.0")

    expect(() => vendorPackages([a, b], outDir)).toThrow(
      /Cannot vendor "dep".*2\.0\.0.*1\.0\.0.*node_modules\/dep/
    )
  })

  it("accepts symlinks to the same physical root silently", () => {
    const warn = jest.fn()
    const root = install("dep", "dep")
    const link = path.join(project, "link")
    symlinkSync(root, link, "junction")

    expect(vendorPackages([root, link], outDir, { warn })).toEqual(
      new Map([["dep", root]])
    )
    expect(warn).not.toHaveBeenCalled()
  })
})
