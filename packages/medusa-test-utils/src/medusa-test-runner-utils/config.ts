import { dirname } from "path"
import {
  FeatureFlag,
  getConfigFile,
  discoverAndRegisterFeatureFlags,
} from "@medusajs/framework/utils"

export async function configLoaderOverride(
  entryDirectory: string,
  override: { clientUrl: string; debug?: boolean; schema?: string }
) {
  const { configManager } = await import("@medusajs/framework/config")
  const { logger } = await import("@medusajs/framework")

  await discoverAndRegisterFeatureFlags({
    flagDir: entryDirectory,
    projectConfigFlags: {},
    router: FeatureFlag,
    logger,
  })

  const { configModule, error } = await getConfigFile<
    ReturnType<typeof configManager.loadConfig>
  >(entryDirectory, "medusa-config")

  if (error) {
    throw new Error(error.message || "Error during config loading")
  }

  // The runner loads the modules before `startApp` runs the feature flag
  // loaders, so the flags set in the config, the app's and the core's, have to
  // be registered here for the modules to see them
  for (const flagDir of [
    entryDirectory,
    dirname(require.resolve("@medusajs/medusa")),
  ]) {
    await discoverAndRegisterFeatureFlags({
      flagDir,
      projectConfigFlags: configModule.featureFlags ?? {},
      router: FeatureFlag,
      logger,
    })
  }

  configModule.projectConfig.databaseDriverOptions
  configModule.projectConfig.databaseUrl = override.clientUrl
  configModule.projectConfig.databaseLogging = !!override.debug
  if (override.schema && override.schema !== "public") {
    configModule.projectConfig.databaseSchema = override.schema
  }
  configModule.projectConfig.databaseDriverOptions =
    override.clientUrl.includes("localhost")
      ? {}
      : {
          connection: {
            ssl: { rejectUnauthorized: false },
          },
          idle_in_transaction_session_timeout: 20000,
        }

  logger.info("Disabling admin as we run integration tests")
  Object.assign(configModule.admin ?? {}, { disable: true })

  configManager.loadConfig({
    projectConfig: configModule,
    baseDir: entryDirectory,
  })
}
