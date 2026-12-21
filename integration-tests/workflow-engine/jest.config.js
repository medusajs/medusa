process.chdir(__dirname)
const defineJestConfig = require("../../define_jest_config")

const chaos = !!process.env.E2E_CHAOS

module.exports = defineJestConfig({
  rootDir: "./",
  testEnvironment: "<rootDir>/harness/environment.js",
  testMatch: chaos
    ? ["<rootDir>/chaos/**/*.spec.ts"]
    : ["<rootDir>/__tests__/**/*.spec.ts"],
  testTimeout: chaos ? 30 * 60_000 : 180_000,
  // Each spec file runs its own cluster of node processes on its own
  // database, so a few can run side by side.
  maxWorkers: chaos ? 1 : Number(process.env.E2E_MAX_WORKERS ?? 2),
})
