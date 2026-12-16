import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { listCopiedPackages } from "../trace"

describe("listCopiedPackages", () => {
  it("lists the packages of a node_modules tree, nested and scoped ones too", () => {
    const root = mkdtempSync(path.join(tmpdir(), "medusa-packages-"))
    const touch = (file: string) => {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
      writeFileSync(path.join(root, file), "{}")
    }
    touch("a/package.json")
    touch("a/lib/ignored/package.json")
    touch("a/node_modules/b/package.json")
    touch("@scope/c/package.json")
    touch(".pnpm/d@1.0.0/node_modules/d/package.json")
    // A link is not a copy of its own
    symlinkSync(
      path.join(root, "a"),
      path.join(root, ".pnpm/d@1.0.0/node_modules/a")
    )

    expect(listCopiedPackages(root)).toEqual([
      ".pnpm/d@1.0.0/node_modules/d/package.json",
      "@scope/c/package.json",
      "a/node_modules/b/package.json",
      "a/package.json",
    ])
  })

  it("lists nothing when there is no node_modules", () => {
    expect(listCopiedPackages("/does/not/exist")).toEqual([])
  })
})
