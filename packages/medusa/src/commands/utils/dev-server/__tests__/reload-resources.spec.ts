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
  getBrokenModules: jest.fn(() => []),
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

import { logger } from "@medusajs/framework/logger"
import { reloadResources } from "../index"
import { getResourceType } from "../types"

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

  it("should do nothing for a file nothing loaded", async () => {
    mockCacheManager.isCached.mockReturnValue(false)

    await reload("/project/src/lib/unused.ts")

    expect(mockCacheManager.clear).not.toHaveBeenCalled()
    expect(mockApiLoader.load).not.toHaveBeenCalled()
  })
})

describe("getResourceType", () => {
  it.each([
    ["/project/src/api/store/route.ts", "route"],
    ["/project/src/workflows/steps/step.ts", "workflow"],
    ["/project/src/subscribers/order-placed.ts", "subscriber"],
    ["/project/src/jobs/sync.ts", "job"],
    ["/project/src/modules/brand/service.ts", "module"],
    ["/project/src/lib/api/client.ts", undefined],
    ["/project/src/workflows-utils/x.ts", undefined],
    ["/project/src/constructor/x.ts", undefined],
    ["/project/api/route.ts", undefined],
    ["/elsewhere/src/api/route.ts", undefined],
  ])("should give %s the type %s", (filePath, type) => {
    expect(getResourceType(filePath, "/project")).toBe(type)
  })

  it("should read Windows paths", () => {
    jest.isolateModules(() => {
      jest.doMock("path", () => jest.requireActual("path").win32)
      const { getResourceType } = require("../types")

      expect(
        getResourceType("C:\\project\\src\\api\\store\\route.ts", "C:\\project")
      ).toBe("route")
    })
  })
})
