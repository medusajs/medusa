import { mkdirSync, mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import {
  capList,
  describeManifest,
  describeUnreadable,
  describeVerification,
  describeVerificationProblems,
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

describe("capList", () => {
  it("keeps short lists", () => {
    expect(capList(["a", "b"])).toEqual(["a", "b"])
  })

  it("cuts long lists and counts what was left out", () => {
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i}`)
    const capped = capList(lines)

    expect(capped).toHaveLength(21)
    expect(capped[19]).toBe("line 19")
    expect(capped[20]).toBe("and 5 more")
  })
})

describe("verification messages", () => {
  const clean = {
    different: [],
    onlyByLoading: [],
    onlyByReading: [],
    expected: 3,
  }

  it("says nothing without a verification", () => {
    expect(describeVerification(undefined)).toBeUndefined()
    expect(describeVerificationProblems(undefined)).toBeUndefined()
  })

  it("summarises the counts on one line", () => {
    const line = describeVerification({ ...clean, different: ["a"] })

    expect(line).toContain("1 different")
    expect(line).toContain("0 only found by loading")
    expect(line).toContain("3 more only found by loading, expected")
    expect(line).not.toContain("\n")
  })

  it("doesn't warn when nothing differs", () => {
    expect(describeVerificationProblems(clean)).toBeUndefined()
  })

  it("lists what differs, capped", () => {
    const message = describeVerificationProblems({
      ...clean,
      different: ["routes: /a"],
      onlyByReading: Array.from({ length: 22 }, (_, i) => `workflows: w${i}`),
      failedToLoad: ["/b.js: boom"],
    })!

    expect(message).toContain("routes: /a")
    expect(message).toContain("workflows: w19")
    expect(message).not.toContain("workflows: w20")
    expect(message).toContain("and 2 more")
    expect(message).toContain("/b.js: boom")
    expect(message).not.toContain("Found by loading only")
  })
})
