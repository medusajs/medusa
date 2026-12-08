const mockApiLoader = {
  clearAllResources: jest.fn(),
  load: jest.fn(async () => {}),
}

const mockCacheManager = {
  isCached: jest.fn(() => true),
  // Reports every file in `mockClearedFiles` as cleared
  clear: jest.fn(async (_path, _logger, onClear) => {
    for (const file of mockClearedFiles) {
      await onClear?.(file)
    }
    return mockClearedFiles.length
  }),
  getBrokenModuleCount: jest.fn(() => 0),
  getBrokenModules: jest.fn((): string[] => []),
  addBrokenModule: jest.fn(),
  removeBrokenModule: jest.fn(),
}

let mockClearedFiles: string[] = []

jest.mock("@medusajs/framework", () => ({
  container: { resolve: jest.fn(() => ({})) },
  MedusaAppLoader: jest.fn(),
}))

jest.mock("@medusajs/framework/logger", () => ({
  logger: {
    info: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock("@medusajs/framework/subscribers", () => ({
  SubscriberLoader: jest.fn(),
}))
jest.mock("@medusajs/framework/jobs", () => ({ JobLoader: jest.fn() }))

jest.mock("@medusajs/framework/utils", () => ({
  globalDevServerRegistry: new Map(),
  inverseDevServerRegistry: new Map(),
  Modules: { EVENT_BUS: "event_bus" },
  ContainerRegistrationKeys: { CONFIG_MODULE: "configModule" },
  dynamicImport: jest.fn(),
}))

jest.mock("../module-cache-manager", () => ({
  ModuleCacheManager: jest.fn(() => mockCacheManager),
}))

;(global as any).__MEDUSA_HMR_API_LOADER__ = mockApiLoader
;(global as any).WorkflowManager = { unregister: jest.fn() }

import { logger } from "@medusajs/framework/logger"
import fs from "fs"
import os from "os"
import path from "path"
import {
  hmrStatusTracker,
  reloadChangedFiles,
  reloadResources,
} from "../index"

const reload = (absoluteFilePath: string) =>
  reloadResources({
    logSource: "[HMR]",
    action: "change",
    absoluteFilePath,
    logger: logger as any,
    rootDirectory: "/project",
  })

describe("reloadResources", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCacheManager.isCached.mockReturnValue(true)
    mockClearedFiles = []
  })

  it("should reload the API once when a route file changes", async () => {
    await reload("/project/src/api/store/custom/route.ts")

    expect(mockApiLoader.clearAllResources).toHaveBeenCalledTimes(1)
    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
  })

  it("should reload the API once when a file used by several routes changes", async () => {
    mockClearedFiles = [
      "/project/src/lib/client.ts",
      "/project/src/api/store/a/route.ts",
      "/project/src/api/store/b/route.ts",
    ]

    await reload("/project/src/lib/client.ts")

    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
  })

  it("should fail, so the server restarts, when a loaded file isn't used by anything it reloads", async () => {
    mockClearedFiles = [
      "/project/src/lib/link-helper.ts",
      "/project/src/links/product-brand.ts",
    ]

    await expect(
      reload("/project/src/lib/link-helper.ts")
    ).rejects.toMatchObject({
      name: "HMRReloadError",
    })
    expect(mockApiLoader.load).not.toHaveBeenCalled()
  })

  it("should do nothing for a file nothing loaded and record a warning", async () => {
    mockCacheManager.isCached.mockReturnValue(false)
    hmrStatusTracker.beginReload()

    await reload("/project/src/lib/unused.ts")

    expect(mockCacheManager.clear).not.toHaveBeenCalled()
    expect(mockApiLoader.load).not.toHaveBeenCalled()
    expect(hmrStatusTracker.getSnapshot().warnings).toEqual([
      "src/lib/unused.ts is not imported by any loaded module — skipped",
    ])
  })

  it("should reload the API once when a step used by several routes changes", async () => {
    // The workflow reloader requires the step file, so it has to exist
    const rootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "hmr-"))
    const stepFile = path.join(rootDirectory, "src", "workflows", "step.js")
    fs.mkdirSync(path.dirname(stepFile), { recursive: true })
    fs.writeFileSync(stepFile, "")

    mockClearedFiles = [
      path.join(rootDirectory, "src", "api", "a", "route.ts"),
      path.join(rootDirectory, "src", "api", "b", "route.ts"),
    ]

    // The reloaders keep the root directory of the first reload, so use
    // a fresh copy of them
    let isolatedReloadResources!: typeof reloadResources
    jest.isolateModules(() => {
      isolatedReloadResources = require("../index").reloadResources
    })

    try {
      await isolatedReloadResources({
        logSource: "[HMR]",
        action: "change",
        absoluteFilePath: stepFile,
        logger: logger as any,
        rootDirectory,
      })
    } finally {
      fs.rmSync(rootDirectory, { recursive: true, force: true })
    }

    expect(mockApiLoader.clearAllResources).toHaveBeenCalledTimes(1)
    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
  })

  it("should reload the API once for a batch of changes", async () => {
    mockClearedFiles = [
      "/project/src/lib/client.ts",
      "/project/src/api/store/c/route.ts",
    ]

    await reloadChangedFiles({
      logSource: "[HMR]",
      changes: [
        { action: "change", file: "/project/src/api/store/a/route.ts" },
        { action: "change", file: "/project/src/api/store/b/route.ts" },
        { action: "change", file: "/project/src/lib/client.ts" },
      ],
      logger: logger as any,
      rootDirectory: "/project",
    })

    expect(mockApiLoader.clearAllResources).toHaveBeenCalledTimes(1)
    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
  })

  it("should fail the whole batch, so the server restarts, when one file can't be reloaded", async () => {
    await expect(
      reloadChangedFiles({
        logSource: "[HMR]",
        changes: [
          { action: "change", file: "/project/src/api/store/a/route.ts" },
          { action: "change", file: "/project/medusa-config.ts" },
        ],
        logger: logger as any,
        rootDirectory: "/project",
      })
    ).rejects.toMatchObject({ name: "HMRReloadError" })
    expect(mockApiLoader.load).not.toHaveBeenCalled()
  })

  it("should use apiLoader.reloadFiles with changed and cleared API files when available", async () => {
    const reloadFiles = jest.fn(async () => {})
    ;(mockApiLoader as any).reloadFiles = reloadFiles
    mockClearedFiles = [
      "/project/src/api/store/a/route.ts",
      "/project/src/api/middlewares.ts",
    ]

    try {
      await reloadChangedFiles({
        logSource: "[HMR]",
        changes: [
          { action: "change", file: "/project/src/api/store/a/validators.ts" },
          { action: "add", file: "/project/src/api/store/b/route.ts" },
        ],
        logger: logger as any,
        rootDirectory: "/project",
      })

      expect(reloadFiles).toHaveBeenCalledTimes(1)
      expect(reloadFiles).toHaveBeenCalledWith([
        { action: "change", file: "/project/src/api/store/a/validators.ts" },
        { action: "change", file: "/project/src/api/store/a/route.ts" },
        { action: "change", file: "/project/src/api/middlewares.ts" },
        { action: "add", file: "/project/src/api/store/b/route.ts" },
      ])
      expect(mockApiLoader.clearAllResources).not.toHaveBeenCalled()
      expect(mockApiLoader.load).not.toHaveBeenCalled()
    } finally {
      delete (mockApiLoader as any).reloadFiles
    }
  })

  it("should reload routes that import from a changed custom module", async () => {
    const { container, MedusaAppLoader } = require("@medusajs/framework")
    const { dynamicImport } = require("@medusajs/framework/utils")

    const moduleIndex = "/project/src/modules/blog/index.ts"
    const importingRoute = "/project/src/api/store/blog/route.ts"

    container.resolve.mockImplementation((key: string) => {
      if (key === "configModule") {
        return { modules: { blog: { resolve: "./src/modules/blog" } } }
      }
      return {}
    })

    dynamicImport.mockResolvedValue({
      default: {
        service: {
          prototype: { __joinerConfig: () => ({ serviceName: "blog" }) },
        },
      },
    })

    MedusaAppLoader.mockImplementation(() => ({
      reloadSingleModule: jest.fn(async () => ({})),
    }))

    mockClearedFiles = [importingRoute, moduleIndex]

    await reloadChangedFiles({
      logSource: "[HMR]",
      changes: [
        { action: "change", file: "/project/src/modules/blog/index.ts" },
      ],
      logger: logger as any,
      rootDirectory: "/project",
    })

    expect(mockApiLoader.clearAllResources).toHaveBeenCalledTimes(1)
    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
  })

  it("should track a route as broken when reloadFiles throws a syntax/import error", async () => {
    const reloadFiles = jest.fn(async () => {
      throw new SyntaxError("Unexpected end of input")
    })
    ;(mockApiLoader as any).reloadFiles = reloadFiles

    try {
      await expect(
        reloadChangedFiles({
          logSource: "[HMR]",
          changes: [
            { action: "change", file: "/project/src/api/store/broken/route.ts" },
          ],
          logger: logger as any,
          rootDirectory: "/project",
        })
      ).rejects.toThrow("Unexpected end of input")

      expect(mockCacheManager.addBrokenModule).toHaveBeenCalledWith(
        "/project/src/api/store/broken/route.ts"
      )
    } finally {
      delete (mockApiLoader as any).reloadFiles
    }
  })

  it("should mark a workflow broken when an imported helper fails, and recover when the helper is fixed", async () => {
    const rootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "hmr-wf-"))
    const helperFile = path.join(rootDirectory, "src", "lib", "helper.js")
    const workflowFile = path.join(rootDirectory, "src", "workflows", "wf.js")
    fs.mkdirSync(path.dirname(helperFile), { recursive: true })
    fs.mkdirSync(path.dirname(workflowFile), { recursive: true })

    const flagFile = path.join(rootDirectory, "fixed.flag")
    fs.writeFileSync(
      helperFile,
      `if (!require("fs").existsSync(${JSON.stringify(flagFile)})) { throw new SyntaxError("broken helper") }\nmodule.exports = { ok: true }\n`
    )
    fs.writeFileSync(
      workflowFile,
      `const h = require(${JSON.stringify(helperFile)}); module.exports = { h }`
    )

    const brokenSet = new Set<string>()
    mockCacheManager.addBrokenModule.mockImplementation((p: string) =>
      brokenSet.add(p)
    )
    mockCacheManager.removeBrokenModule.mockImplementation((p: string) =>
      brokenSet.delete(p)
    )
    mockCacheManager.getBrokenModuleCount.mockImplementation(
      () => brokenSet.size
    )
    mockCacheManager.getBrokenModules.mockImplementation(() =>
      Array.from(brokenSet)
    )
    ;(mockCacheManager as any).clearSingleModule = jest.fn((p: string) => {
      delete require.cache[p]
    })

    mockClearedFiles = [helperFile, workflowFile]

    let isolatedReloadChangedFiles!: typeof reloadChangedFiles
    jest.isolateModules(() => {
      isolatedReloadChangedFiles = require("../index").reloadChangedFiles
    })

    try {
      // 1. Broken helper fails to reload the workflow and marks the workflow broken
      await expect(
        isolatedReloadChangedFiles({
          logSource: "[HMR]",
          changes: [{ action: "change", file: helperFile }],
          logger: logger as any,
          rootDirectory,
        })
      ).rejects.toThrow()

      expect(brokenSet.has(workflowFile)).toBe(true)

      // 2. Fix the helper; helper is no longer in require.cache, so reloadImporters
      //    returns early, and RecoveryService retries and recovers the workflow
      fs.writeFileSync(flagFile, "ok")
      delete require.cache[helperFile]
      delete require.cache[workflowFile]
      mockCacheManager.isCached.mockReturnValue(false)
      mockClearedFiles = []

      await isolatedReloadChangedFiles({
        logSource: "[HMR]",
        changes: [{ action: "change", file: helperFile }],
        logger: logger as any,
        rootDirectory,
      })

      expect(brokenSet.size).toBe(0)
    } finally {
      delete require.cache[helperFile]
      delete require.cache[workflowFile]
      mockCacheManager.addBrokenModule.mockReset()
      mockCacheManager.removeBrokenModule.mockReset()
      mockCacheManager.getBrokenModuleCount.mockReturnValue(0)
      mockCacheManager.getBrokenModules.mockReturnValue([])
      fs.rmSync(rootDirectory, { recursive: true, force: true })
    }
  })

  it("should still reload later files in a batch when an earlier file has a recoverable error", async () => {
    const rootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "hmr-batch-"))
    const badSubscriber = path.join(
      rootDirectory,
      "src",
      "subscribers",
      "bad.js"
    )
    const goodRoute = path.join(
      rootDirectory,
      "src",
      "api",
      "store",
      "good",
      "route.ts"
    )
    fs.mkdirSync(path.dirname(badSubscriber), { recursive: true })
    fs.writeFileSync(badSubscriber, "module.exports = (")

    const reloadFiles = jest.fn(async () => {})
    ;(mockApiLoader as any).reloadFiles = reloadFiles

    let isolatedReloadChangedFiles!: typeof reloadChangedFiles
    jest.isolateModules(() => {
      isolatedReloadChangedFiles = require("../index").reloadChangedFiles
    })

    try {
      await expect(
        isolatedReloadChangedFiles({
          logSource: "[HMR]",
          changes: [
            { action: "change", file: badSubscriber },
            { action: "change", file: goodRoute },
          ],
          logger: logger as any,
          rootDirectory,
        })
      ).rejects.toThrow()

      // First file was marked broken, AND second file was still reloaded
      expect(mockCacheManager.addBrokenModule).toHaveBeenCalledWith(
        badSubscriber
      )
      expect(reloadFiles).toHaveBeenCalledTimes(1)
      expect(reloadFiles).toHaveBeenCalledWith([
        { action: "change", file: goodRoute },
      ])
    } finally {
      delete (mockApiLoader as any).reloadFiles
      delete require.cache[badSubscriber]
      fs.rmSync(rootDirectory, { recursive: true, force: true })
    }
  })
})
