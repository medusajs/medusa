import { mkdir, mkdtemp, rm, writeFile } from "fs/promises"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { getViteConfig } from "../config"

describe("getViteConfig", () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "admin-bundler-config-"))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it("resolves the tsconfig paths aliases of a local plugin's admin source", async () => {
    const pluginAdmin = path.join(dir, "plugin/src/admin")
    await mkdir(path.join(pluginAdmin, "components"), { recursive: true })
    await mkdir(path.join(dir, "host"), { recursive: true })
    await writeFile(
      path.join(dir, "plugin/tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          paths: { "@components/*": ["./src/admin/components/*"] },
        },
      })
    )
    await writeFile(
      path.join(pluginAdmin, "components/label.ts"),
      `export const label = "aliased-label-value"`
    )
    const entry = path.join(pluginAdmin, "entry.ts")
    await writeFile(entry, `import { label } from "@components/label"\nlabel`)

    const config = await getViteConfig({ path: "/app", outDir: "build" })

    const { createServer } = await import("vite")
    const server = await createServer({
      root: path.join(dir, "host"),
      configFile: false,
      logLevel: "silent",
      resolve: config.resolve,
      server: { middlewareMode: true, fs: { allow: [dir] } },
      optimizeDeps: { noDiscovery: true },
    })

    try {
      const result = await server.transformRequest(entry)
      expect(result?.code).toContain("components/label.ts")
    } finally {
      await server.close()
    }
  })
})
