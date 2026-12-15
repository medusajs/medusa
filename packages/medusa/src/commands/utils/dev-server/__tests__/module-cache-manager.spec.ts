import fs from "fs"
import os from "os"
import path from "path"
import { ModuleCacheManager } from "../module-cache-manager"

describe("ModuleCacheManager", () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mcm-")))
  })

  afterEach(() => {
    for (const key of Object.keys(require.cache)) {
      if (key.startsWith(tmpDir)) {
        delete require.cache[key]
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  const writeModule = (relPath: string, content: string): string => {
    const fullPath = path.join(tmpDir, relPath)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, content)
    return fullPath
  }

  it("should clear the target module and its transitive parents without clearing unchanged descendants", async () => {
    const dep = writeModule(
      "lib/unchanged-dep.js",
      "module.exports = { ok: true }"
    )
    const target = writeModule(
      "lib/helper.js",
      `const dep = require(${JSON.stringify(dep)}); module.exports = { dep }`
    )
    const parent = writeModule(
      "workflows/my-workflow.js",
      `const helper = require(${JSON.stringify(target)}); module.exports = { helper }`
    )
    const grandParent = writeModule(
      "api/store/custom/route.js",
      `const wf = require(${JSON.stringify(parent)}); module.exports = { wf }`
    )

    require(grandParent)

    const manager = new ModuleCacheManager("[HMR]")
    const cleared: string[] = []

    await manager.clear(
      target,
      undefined,
      async (p) => {
        if (p.startsWith(tmpDir)) {
          cleared.push(p)
        }
      },
      false
    )

    expect(cleared).toEqual([grandParent, parent, target])
    expect(cleared).not.toContain(dep)
  })

  it("should handle circular parent dependencies without infinite recursion", async () => {
    const aPath = path.join(tmpDir, "lib/a.js")
    const bPath = path.join(tmpDir, "lib/b.js")
    writeModule(
      "lib/a.js",
      `exports.name = "a"; exports.b = require(${JSON.stringify(bPath)})`
    )
    writeModule(
      "lib/b.js",
      `exports.name = "b"; exports.a = require(${JSON.stringify(aPath)})`
    )

    require(aPath)

    const manager = new ModuleCacheManager("[HMR]")
    const cleared: string[] = []

    await manager.clear(
      aPath,
      undefined,
      async (p) => {
        if (p.startsWith(tmpDir)) {
          cleared.push(p)
        }
      },
      false
    )

    expect(cleared).toEqual(expect.arrayContaining([aPath, bPath]))
    expect(cleared).toHaveLength(2)
  })

  it("should skip node_modules entries when traversing parents", async () => {
    const target = writeModule(
      "lib/helper.js",
      "module.exports = { ok: true }"
    )
    const nodeMod = writeModule(
      "node_modules/some-pkg/index.js",
      `module.exports = require(${JSON.stringify(target)})`
    )

    require(nodeMod)

    const manager = new ModuleCacheManager("[HMR]")
    const cleared: string[] = []

    await manager.clear(
      target,
      undefined,
      async (p) => {
        if (p.startsWith(tmpDir)) {
          cleared.push(p)
        }
      },
      false
    )

    expect(cleared).toEqual([target])
    expect(cleared).not.toContain(nodeMod)
  })
})
