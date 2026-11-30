import { mkdirSync, mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { describeManifest } from "../manifest"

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
