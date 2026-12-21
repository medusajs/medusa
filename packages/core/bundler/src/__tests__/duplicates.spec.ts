import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  describeDuplicatePackages,
  findDuplicatePackages,
} from "../duplicates"

function createProject(packages: Record<string, Record<string, unknown>>) {
  const directory = realpathSync(
    mkdtempSync(path.join(tmpdir(), "medusa-duplicates-"))
  )
  const files: string[] = []
  for (const [location, pkg] of Object.entries(packages)) {
    const root = path.join(directory, location)
    mkdirSync(path.join(root, "dist"), { recursive: true })
    writeFileSync(path.join(root, "package.json"), JSON.stringify(pkg))
    writeFileSync(path.join(root, "dist/index.js"), "")
    files.push(path.join(root, "dist/index.js"))
  }
  return { directory, files }
}

describe("findDuplicatePackages", () => {
  it("finds a Medusa package installed twice at the same version, with the peer that differs", () => {
    const utils = {
      name: "@medusajs/utils",
      version: "2.23.2",
      peerDependencies: { express: "^5.3.0", "@types/node": "*" },
    }
    const { directory, files } = createProject({
      "node_modules/@medusajs/utils": utils,
      "node_modules/@medusajs/framework": {
        name: "@medusajs/framework",
        version: "2.23.2",
      },
      "node_modules/@medusajs/framework/node_modules/@medusajs/utils": utils,
      "node_modules/express": { name: "express", version: "4.21.2" },
      "node_modules/@medusajs/framework/node_modules/express": {
        name: "express",
        version: "5.3.0",
      },
      "node_modules/@types/node": { name: "@types/node", version: "22.0.0" },
    })

    const duplicates = findDuplicatePackages(files)

    expect(duplicates).toEqual([
      {
        name: "@medusajs/utils",
        copies: [
          {
            root: path.join(
              directory,
              "node_modules/@medusajs/framework/node_modules/@medusajs/utils"
            ),
            version: "2.23.2",
          },
          {
            root: path.join(directory, "node_modules/@medusajs/utils"),
            version: "2.23.2",
          },
        ],
        peers: [{ name: "express", versions: ["5.3.0", "4.21.2"] }],
      },
    ])

    const message = describeDuplicatePackages(duplicates, directory)
    expect(message).toContain("More than one copy of a Medusa package")
    expect(message).toContain(
      "- @medusajs/utils: 2.23.2 in node_modules/@medusajs/framework/node_modules/@medusajs/utils, 2.23.2 in node_modules/@medusajs/utils. They were installed with different versions of express (5.3.0, 4.21.2)."
    )
  })

  it("finds copies in a pnpm layout", () => {
    const utils = {
      name: "@medusajs/utils",
      version: "2.23.2",
      peerDependencies: { express: "^5.3.0" },
    }
    const { files } = createProject({
      "node_modules/.pnpm/@medusajs+utils@2.23.2_express@4.21.2/node_modules/@medusajs/utils":
        utils,
      "node_modules/.pnpm/@medusajs+utils@2.23.2_express@4.21.2/node_modules/express":
        { name: "express", version: "4.21.2" },
      "node_modules/.pnpm/@medusajs+utils@2.23.2_express@5.3.0/node_modules/@medusajs/utils":
        utils,
      "node_modules/.pnpm/@medusajs+utils@2.23.2_express@5.3.0/node_modules/express":
        { name: "express", version: "5.3.0" },
    })

    const [duplicate] = findDuplicatePackages(files)

    expect(duplicate.name).toBe("@medusajs/utils")
    expect(duplicate.copies).toHaveLength(2)
    expect(duplicate.peers).toEqual([
      { name: "express", versions: ["4.21.2", "5.3.0"] },
    ])
  })

  it("leaves single copies, other packages and the app's own files alone", () => {
    const { directory, files } = createProject({
      "node_modules/@medusajs/utils": {
        name: "@medusajs/utils",
        version: "2.23.2",
      },
      // Different versions of a third-party package are routine
      "node_modules/lodash": { name: "lodash", version: "4.17.21" },
      "node_modules/other/node_modules/lodash": {
        name: "lodash",
        version: "3.10.1",
      },
    })
    mkdirSync(path.join(directory, "src"))
    writeFileSync(path.join(directory, "src/index.js"), "")

    expect(
      findDuplicatePackages([...files, path.join(directory, "src/index.js")])
    ).toEqual([])
  })

  it("doesn't take a nameless package.json inside a package for a second copy", () => {
    const { directory, files } = createProject({
      "node_modules/@medusajs/utils": {
        name: "@medusajs/utils",
        version: "2.23.2",
      },
    })
    const inner = path.join(directory, "node_modules/@medusajs/utils/dist/esm")
    mkdirSync(inner, { recursive: true })
    writeFileSync(path.join(inner, "package.json"), `{"type":"module"}`)
    writeFileSync(path.join(inner, "index.js"), "")

    expect(
      findDuplicatePackages([...files, path.join(inner, "index.js")])
    ).toEqual([])
  })

  it("reports copies of different versions and several packages", () => {
    const { directory, files } = createProject({
      "node_modules/@medusajs/utils": { name: "@medusajs/utils", version: "2.23.2" },
      "node_modules/plugin/node_modules/@medusajs/utils": {
        name: "@medusajs/utils",
        version: "2.21.0",
      },
      "node_modules/@medusajs/types": { name: "@medusajs/types", version: "2.23.2" },
      "node_modules/plugin/node_modules/@medusajs/types": {
        name: "@medusajs/types",
        version: "2.21.0",
      },
    })

    const duplicates = findDuplicatePackages(files)

    expect(duplicates.map((duplicate) => duplicate.name)).toEqual([
      "@medusajs/types",
      "@medusajs/utils",
    ])
    const message = describeDuplicatePackages(duplicates, directory)
    expect(message).toContain("some Medusa packages are installed")
    expect(message).toContain(
      "- @medusajs/utils: 2.23.2 in node_modules/@medusajs/utils, 2.21.0 in node_modules/plugin/node_modules/@medusajs/utils."
    )
  })
})
