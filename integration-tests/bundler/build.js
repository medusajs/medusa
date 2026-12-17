const path = require("node:path")
const { bundleBackend } = require("../../packages/core/bundler/dist")
const directory = process.cwd()
const outDir = path.join(directory, ".medusa/server")
const medusaDist = path.dirname(
  require.resolve("@medusajs/medusa", { paths: [directory] })
)
const { collectBuildManifest } = require(
  path.join(medusaDist, "commands/utils/bundle/collect")
)

bundleBackend({
  directory,
  outDir,
  medusaDist,
  logger: { ...console, debug: () => {} },
  collect: () => collectBuildManifest(outDir),
}).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
