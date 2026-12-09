import { mkdirSync, mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import {
  describeManifest,
  describeUnreadable,
  listUnreadable,
} from "../manifest"

describe("describeManifest", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "bundler-manifest-"))

  const file = (pkg: string, name: string) => {
    const root = path.join(dir, pkg)
    mkdirSync(path.join(root, "dist"), { recursive: true })
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: pkg })
    )
    return path.join(root, "dist", name)
  }

  it("counts the project's routes and workflows, not Medusa's", () => {
    const manifest = {
      routes: {
        [file("my-app", "a/route.js")]: { methods: ["GET"] },
        [file("my-plugin", "b/route.js")]: { methods: ["GET"] },
        [file("@medusajs/medusa", "c/route.js")]: { methods: ["GET"] },
        [file("@medusajs/medusa", "d/route.js")]: { methods: ["GET"] },
      },
      workflows: {
        "my-workflow": file("my-app", "workflows/w.js"),
        "create-product": file("@medusajs/core-flows", "w.js"),
      },
      lazyModules: { product: { joinerConfig: {} } },
    } as any

    const line = describeManifest(manifest)
    expect(line).toBe("Collected build manifest: 2 routes, 1 workflows")
    expect(line).not.toContain("lazy")
  })
})

describe("describeUnreadable", () => {
  it("says nothing when every file could be described", () => {
    expect(describeUnreadable(undefined)).toBeUndefined()
    expect(describeUnreadable({})).toBeUndefined()
  })

  it("counts the files on one line", () => {
    const line = describeUnreadable({
      "/a.js": "route: x",
      "/b.js": "route: y",
    })

    expect(line).toContain("2 files could not be described")
    expect(line).not.toContain("\n")
    expect(line).not.toContain("/a.js")
  })

  it("lists the files with their reasons", () => {
    expect(listUnreadable({ "/a.js": "route: x" })).toEqual(["/a.js: route: x"])
  })
})
