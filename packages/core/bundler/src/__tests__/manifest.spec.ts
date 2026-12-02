import { mkdirSync, mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { describeFailedLoads, describeManifest } from "../manifest"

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

describe("describeFailedLoads", () => {
  const outDir = path.join(os.tmpdir(), "app", ".medusa", "server")

  it("lists the files with what they threw, relative to the build output", () => {
    const message = describeFailedLoads(
      {
        [path.join(outDir, "src/subscribers/order-placed.js")]:
          "The Mixpanel Client needs a Mixpanel token: `init(token)`",
        [path.join(outDir, "src/api/store/custom/route.js")]: "boom",
      },
      outDir
    )

    expect(message.split("\n")).toEqual([
      "2 files could not be loaded while building the bundle:",
      "- src/api/store/custom/route.js: boom",
      "- src/subscribers/order-placed.js: The Mixpanel Client needs a Mixpanel token: `init(token)`",
      expect.stringContaining(
        "They load when the app starts instead of on first use, as in a build without --bundle."
      ),
    ])
    expect(message).toContain("make the variable available to the build")
  })

  it("caps a long list", () => {
    const failed = Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [
        path.join(outDir, `src/api/r${String(i).padStart(2, "0")}/route.js`),
        "boom",
      ])
    )

    const lines = describeFailedLoads(failed, outDir).split("\n")

    expect(lines[0]).toBe(
      "25 files could not be loaded while building the bundle:"
    )
    expect(lines).toHaveLength(23)
    expect(lines[21]).toBe("- and 5 more")
  })

  it("speaks of one file as one", () => {
    const message = describeFailedLoads(
      { [path.join(outDir, "src/api/a/route.js")]: "boom" },
      outDir
    )

    expect(message).toContain("1 file could not be loaded")
    expect(message).toContain("It loads when the app starts")
  })
})
