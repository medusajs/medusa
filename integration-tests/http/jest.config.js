process.chdir(__dirname)
const path = require("path")
const defineJestConfig = require("../../define_jest_config")

// MEDUSA_TEST_BUNDLE runs the suites against a bundled build of this app: a
// directory, or `true` for the one `yarn build:bundle` writes
if (process.env.MEDUSA_TEST_BUNDLE === "true") {
  process.env.MEDUSA_TEST_BUNDLE = path.join(
    __dirname,
    ".medusa/app/.medusa/server"
  )
}
const bundleDir = "@medusajs/test-utils/dist/medusa-test-runner-utils"
const bundled = process.env.MEDUSA_TEST_BUNDLE
  ? {
      testEnvironment: require.resolve(`${bundleDir}/bundle-environment`),
      resolver: require.resolve(`${bundleDir}/bundle-resolver`),
      // One worker per test file: the bundle loads once per process
      workerIdleMemoryLimit: "1KB",
    }
  : {}

module.exports = defineJestConfig({
  testEnvironment: `node`,
  testPathIgnorePatterns: [
    `/examples/`,
    `/www/`,
    `/dist/`,
    `/node_modules/`,
    `<rootDir>/node_modules/`,
    `__tests__/fixtures`,
    `__testfixtures__`,
    `.cache`,
    "__fixtures__",
  ],
  setupFiles: ["../setup-env.js"],
  ...bundled,
})
