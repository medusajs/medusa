const native = globalThis.nativeRequire
const globals = globalThis.hostGlobal
// Respect Jest's --silent flag for logs from the native application too.
globals.console = globalThis.console
// Jest spies replace fetch in its VM, while the plugin runs in Node.
globals.fetch = (...args) => globalThis.fetch(...args)
globals.jest = jest
const bundle = native(process.env.HTTP_BUNDLE)
const framework = bundle.require("@medusajs/framework")
if (
  native.cache[native.resolve("@medusajs/framework")]?.exports.container ===
  framework.container
) {
  throw new Error("Framework loaded from disk")
}
// The feature-flag specs import the job's spy directly. Point that import
// at the same compiled module the application's scheduler runs.
if (process.env.HTTP_FIXTURE === "feature-flag") {
  jest.doMock("../__fixtures__/feature-flag/src/jobs/test-job", () =>
    bundle.require(`${bundle.directory}/src/jobs/test-job.js`)
  )
}
// Jest has its own module registry. Its imports must share the application's
// workflow definitions, class identities and module registrations.
for (const name of [
  "@medusajs/framework",
  "@medusajs/framework/utils",
  "@medusajs/framework/modules-sdk",
  "@medusajs/framework/http",
  "@medusajs/framework/workflows-sdk",
  "@medusajs/utils",
  "@medusajs/core-flows",
  "@medusajs/medusa/loaders/index",
  "@medusajs/loyalty-plugin/workflows",
]) {
  jest.doMock(name, () => bundle.require(name))
}
jest.doMock("@medusajs/test-utils", () => {
  const utils = native("@medusajs/test-utils")
  return {
    ...utils,
    medusaIntegrationTestRunner(options) {
      for (const key of [
        "describe",
        "beforeAll",
        "beforeEach",
        "afterEach",
        "afterAll",
      ]) {
        globals[key] = globalThis[key]
      }
      return utils.medusaIntegrationTestRunner({
        ...options,
        cwd: bundle.directory,
        medusaConfigFile: bundle.directory,
        testSuite(args) {
          beforeAll(() => {
            if (args.getContainer() !== framework.container) {
              throw new Error("Unexpected container")
            }
            const loader = "@medusajs/medusa/loaders/index"
            const bundled = bundle.require(loader).default
            if (
              native(loader).default !== bundled ||
              native.cache[native.resolve(loader)]?.exports.default === bundled
            ) {
              throw new Error("HTTP server did not use bundled loaders")
            }
          })
          options.testSuite(args)
        },
      })
    },
  }
})
