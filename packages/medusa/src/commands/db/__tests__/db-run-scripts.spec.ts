import { MedusaAppLoader } from "@medusajs/framework"
import { MedusaContainer } from "@medusajs/types"
import { runMigrationScripts } from "../run-scripts"

jest.mock("@medusajs/framework", () => ({
  MedusaAppLoader: jest.fn(),
}))

jest.mock("@medusajs/framework/links", () => ({
  LinkLoader: jest.fn().mockImplementation(() => ({
    load: jest.fn().mockResolvedValue(undefined),
  })),
}))

jest.mock("@medusajs/framework/migrations", () => ({
  MigrationScriptsMigrator: jest.fn().mockImplementation(() => ({
    ensureMigrationsTable: jest.fn().mockResolvedValue(undefined),
    getPendingMigrations: jest.fn().mockResolvedValue([]),
  })),
}))

jest.mock("@medusajs/framework/workflows", () => ({
  WorkflowLoader: jest.fn().mockImplementation(() => ({
    load: jest.fn().mockResolvedValue(undefined),
  })),
}))

jest.mock("@medusajs/framework/modules-sdk", () => ({
  MedusaModule: { clearInstances: jest.fn() },
}))

jest.mock("@medusajs/framework/utils", () => ({
  ContainerRegistrationKeys: { CONFIG_MODULE: "configModule" },
  getResolvedPlugins: jest.fn().mockResolvedValue([]),
  mergePluginModules: jest.fn(),
}))

jest.mock("../../../loaders", () => ({ initializeContainer: jest.fn() }))
jest.mock("../../../loaders/helpers/register-core-workflows", () => ({
  registerCoreWorkflows: jest.fn().mockResolvedValue(undefined),
}))
jest.mock("../../../loaders/search", () => ({
  loadSearchIndexes: jest.fn().mockResolvedValue(undefined),
}))
jest.mock("../../utils", () => ({
  ensureDbExists: jest.fn().mockResolvedValue(undefined),
}))

describe("runMigrationScripts", () => {
  it("loads the modules in server mode, whatever worker mode the config sets", async () => {
    const configModule = { projectConfig: { workerMode: "shared" } }
    const container = {
      resolve: jest.fn(() => configModule),
    } as unknown as MedusaContainer
    let workerModeAtLoad: string | undefined
    jest.mocked(MedusaAppLoader).mockImplementation(
      () =>
        ({
          load: jest.fn(async () => {
            workerModeAtLoad = configModule.projectConfig.workerMode
            return {
              onApplicationStart: jest.fn().mockResolvedValue(undefined),
              onApplicationPrepareShutdown: jest.fn(),
              onApplicationShutdown: jest.fn(),
            }
          }),
        }) as any
    )
    const logger = { info: jest.fn(), log: jest.fn() } as any

    await expect(
      runMigrationScripts({ directory: "/app", container, logger })
    ).resolves.toBe(true)

    expect(workerModeAtLoad).toBe("server")
  })
})
