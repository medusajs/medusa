import { dirname } from "path"

const loadConfigMock = jest.fn()
const getConfigFileMock = jest.fn()
const discoverAndRegisterFeatureFlagsMock = jest.fn()

jest.mock("@medusajs/framework/config", () => ({
  configManager: {
    loadConfig: (...args: unknown[]) => loadConfigMock(...args),
  },
}))

jest.mock("@medusajs/framework", () => ({
  logger: { info: jest.fn() },
}))

jest.mock("@medusajs/framework/utils", () => ({
  FeatureFlag: {},
  discoverAndRegisterFeatureFlags: (...args: unknown[]) =>
    discoverAndRegisterFeatureFlagsMock(...args),
  getConfigFile: (...args: unknown[]) => getConfigFileMock(...args),
}))

import { configLoaderOverride } from "../medusa-test-runner-utils/config"

describe("configLoaderOverride", () => {
  const clientUrl = "postgres://localhost:5432/medusa-test"

  const loadedProjectConfig = async (
    override: Parameters<typeof configLoaderOverride>[1],
    projectConfig: Record<string, unknown> = {},
    featureFlags?: Record<string, unknown>
  ) => {
    getConfigFileMock.mockResolvedValue({
      configModule: {
        projectConfig: { ...projectConfig },
        admin: {},
        featureFlags,
      },
    })

    await configLoaderOverride("/project", override)

    return loadConfigMock.mock.calls.at(-1)![0].projectConfig.projectConfig
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("should apply the database url and logging flag", async () => {
    const projectConfig = await loadedProjectConfig({ clientUrl, debug: true })

    expect(projectConfig.databaseUrl).toBe(clientUrl)
    expect(projectConfig.databaseLogging).toBe(true)
  })

  it("should apply a custom schema to the project config", async () => {
    const projectConfig = await loadedProjectConfig({
      clientUrl,
      schema: "custom",
    })

    expect(projectConfig.databaseSchema).toBe("custom")
  })

  it("should keep the configured schema when the runner uses the default one", async () => {
    const projectConfig = await loadedProjectConfig(
      { clientUrl, schema: "public" },
      { databaseSchema: "from-config" }
    )

    expect(projectConfig.databaseSchema).toBe("from-config")
  })

  it("should register the app's and the core's feature flags with the values set in the config", async () => {
    await loadedProjectConfig({ clientUrl }, {}, { workflow_engine_v2: true })

    const flagDirs = discoverAndRegisterFeatureFlagsMock.mock.calls
      .filter(
        ([options]) => options.projectConfigFlags.workflow_engine_v2 === true
      )
      .map(([options]) => options.flagDir)
    expect(flagDirs).toEqual([
      "/project",
      dirname(require.resolve("@medusajs/medusa")),
    ])
  })
})
