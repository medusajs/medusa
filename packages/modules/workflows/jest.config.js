const defineJestConfig = require("../../../define_jest_config")
module.exports = defineJestConfig({
  setupFiles: ["<rootDir>/setupTests.js"],
})
