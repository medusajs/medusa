import { Compiler } from "@medusajs/framework/build-tools"
import {
  ContainerRegistrationKeys,
  LICENSE_CHECK_ERROR_CODE,
  MedusaError,
} from "@medusajs/framework/utils"
import path from "path"
import { initializeContainer } from "../loaders"
import { generateTypes } from "./utils/generate-types"
import { runLintStep } from "./utils/lint-project"

export default async function build({
  directory,
  adminOnly,
  lint,
  fix,
  quiet,
  bundle,
}: {
  directory: string
  adminOnly: boolean
  lint: boolean
  fix?: boolean
  quiet?: boolean
  bundle?: boolean
}) {
  const container = await initializeContainer(directory, {
    skipDbConnection: true,
    throwOnValidationError: false,
  })
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    await generateTypes({
      directory,
      container,
      logger,
    })
  } catch (error) {
    // Modules resolve for the first time during type generation, which is
    // where a license gated module refuses to load: fail the build on the
    // license message itself rather than wrapping it as a type error.
    if (
      MedusaError.isMedusaError(error) &&
      error.code === LICENSE_CHECK_ERROR_CODE
    ) {
      logger.error(error.message)
    } else {
      logger.error("Error generating types", error as Error)
    }
    process.exit(1)
  }

  // Lint after type generation.
  await runLintStep({ directory, lint, fix, quiet, logger, failOnError: false })

  logger.info("Starting build...")
  const compiler = new Compiler(directory, logger)

  const tsConfig = await compiler.loadTSConfigFile()
  if (!tsConfig) {
    logger.error("Unable to compile application")
    process.exit(1)
  }

  // Platforms can opt projects in without changing their build script
  const shouldBundle = bundle || process.env.MEDUSA_BUILD_BUNDLE === "true"
  if (shouldBundle && !adminOnly) {
    // esbuild (a Go program) holds every bundled module in memory: collect
    // garbage more often, trading some speed for a smaller peak. Set before
    // anything starts esbuild, which reads it once.
    process.env.GOGC ??= "50"
    // The bundle is built from the compiled backend, so compile it first,
    // then build the admin and bundle the backend as one app
    // An optional peer dependency while bundled builds are experimental
    const { bundleBackend } = await import("@medusajs/bundler").catch(() => {
      logger.error(
        "Bundled builds need the @medusajs/bundler package. Install it as a dependency of your project, in the same version as @medusajs/medusa."
      )
      return process.exit(1)
    })
    const { collectBuildManifest } = await import("./utils/bundle/collect.js")
    const backendBuilt = await compiler.buildAppBackend(tsConfig)
    if (!backendBuilt) {
      process.exit(1)
    }
    const bundler = await import("@medusajs/admin-bundler")
    const appBuilt = await compiler.buildApp(tsConfig, bundler, (outDir) =>
      bundleBackend({
        directory,
        outDir,
        logger,
        // @medusajs/medusa's dist folder
        medusaDist: path.join(__dirname, ".."),
        collect: () => collectBuildManifest(outDir),
      })
    )
    process.exit(appBuilt ? 0 : 1)
  }

  const promises: Promise<boolean>[] = []
  if (!adminOnly) {
    promises.push(compiler.buildAppBackend(tsConfig))
  }

  const bundler = await import("@medusajs/admin-bundler")
  promises.push(compiler.buildAppFrontend(adminOnly, tsConfig, bundler))
  const responses = await Promise.all(promises)

  const buildSucceeded = responses.every((response) => response === true)

  if (buildSucceeded) {
    process.exit(0)
  } else {
    process.exit(1)
  }
}
