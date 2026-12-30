import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const nodeEnvs: Record<string, string | undefined> = {}

vi.mock("vite", () => ({
  mergeConfig: (a: object, b: object) => ({ ...a, ...b }),
  build: vi.fn(async () => {
    nodeEnvs.build = process.env.NODE_ENV
  }),
  createBuilder: vi.fn(async (config: any) => {
    nodeEnvs.createBuilder = process.env.NODE_ENV
    const builder = {
      environments: { client: {} },
      build: async () => {
        nodeEnvs.clientBuild = process.env.NODE_ENV
      },
      buildApp: () => config.builder.buildApp(builder),
    }
    return builder
  }),
}))

vi.mock("../../utils/config", () => ({
  getViteConfig: vi.fn(async () => ({})),
}))

import { build, buildApp } from "../build"

describe("build", () => {
  let originalNodeEnv: string | undefined

  beforeEach(() => {
    originalNodeEnv = process.env.NODE_ENV
    for (const key of Object.keys(nodeEnvs)) {
      delete nodeEnvs[key]
    }
  })

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv
  })

  it("should build the admin with NODE_ENV=production and restore it afterwards", async () => {
    process.env.NODE_ENV = "development"

    await build({ outDir: "build", path: "/app" } as any)

    expect(nodeEnvs.build).toBe("production")
    expect(process.env.NODE_ENV).toBe("development")
  })

  it("should leave NODE_ENV unset after the build when it was unset before", async () => {
    delete process.env.NODE_ENV

    await build({ outDir: "build", path: "/app" } as any)

    expect(nodeEnvs.build).toBe("production")
    expect(process.env.NODE_ENV).toBeUndefined()
  })

  it("should build the admin client with NODE_ENV=production and the server with the original NODE_ENV", async () => {
    process.env.NODE_ENV = "development"

    await buildApp({ outDir: "build", path: "/app" } as any, {
      buildServer: async () => {
        nodeEnvs.buildServer = process.env.NODE_ENV
      },
    })

    expect(nodeEnvs.createBuilder).toBe("production")
    expect(nodeEnvs.clientBuild).toBe("production")
    expect(nodeEnvs.buildServer).toBe("development")
    expect(process.env.NODE_ENV).toBe("development")
  })
})
