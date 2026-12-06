const mockApiLoader = {
  clearAllResources: jest.fn(),
  load: jest.fn(async () => {}),
}

const mockCacheManager = {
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
;(global as any).WorkflowManager = { unregister: jest.fn() }

import { logger } from "@medusajs/framework/logger"
import fs from "fs"
import os from "os"
import path from "path"
import { reloadResources } from "../index"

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
    mockClearedFiles = []
  })

  it("should reload the API once when a route file changes", async () => {
    await reload("/project/src/api/store/custom/route.ts")

    expect(mockApiLoader.clearAllResources).toHaveBeenCalledTimes(1)
    expect(mockApiLoader.load).toHaveBeenCalledTimes(1)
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
})
