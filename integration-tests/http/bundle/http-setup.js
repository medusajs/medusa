const path = require("node:path")
let bundle

// Jest imports the spec and test utilities before the runner applies env.
// Resolve each export when read so the runner and tests switch together.
function redirect(name, resolve = () => name) {
  // The framework barrel enumerates exports, but the proxy has no own keys.
  const actual = name === "@medusajs/framework/utils" ? "@medusajs/utils" : name
  function get(_, key) {
    if (key === "__esModule") {
      return true
    }
    const source = bundle
      ? bundle.require(resolve())
      : jest.requireActual(actual)
    return source[key]
  }
  jest.doMock(name, () => new Proxy({}, { get }))
}

for (const name of [
  "@medusajs/framework",
  "@medusajs/framework/utils",
  "@medusajs/framework/modules-sdk",
  "@medusajs/framework/config",
  "@medusajs/framework/logger",
  "@medusajs/framework/migrations",
  "@medusajs/framework/http",
  "@medusajs/framework/workflows-sdk",
  "@medusajs/utils",
  "@medusajs/core-flows",
  "@medusajs/medusa/core-flows",
  "@medusajs/medusa/loaders/index",
  "@medusajs/medusa/loaders/search",
  "@medusajs/loyalty-plugin/workflows",
]) {
  redirect(name)
}
redirect(
  "../__fixtures__/feature-flag/src/jobs/test-job",
  () => `${bundle.directory}/src/jobs/test-job.js`
)

const {
  setTestApplicationPreparer,
  setTestLicense,
} = require("@medusajs/test-utils")
setTestApplicationPreparer(({ medusaConfigFile }) => {
  const name =
    medusaConfigFile === process.cwd()
      ? "default"
      : path.basename(medusaConfigFile)
  bundle = globalThis.loadApp(name, jest)
  // setup-env.js registered the license before the bundled container existed.
  setTestLicense(["rbac", "auth-oidc", "audit"])
  return { cwd: bundle.directory, medusaConfigFile: bundle.directory }
})
