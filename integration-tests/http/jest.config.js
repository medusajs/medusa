process.chdir(__dirname)
const defineJestConfig = require("../../define_jest_config")
module.exports = defineJestConfig({
  testEnvironment: process.env.HTTP_BUNDLE
    ? "./bundle/http-environment.js"
    : "node",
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
  setupFiles: [
    ...(process.env.HTTP_BUNDLE ? ["./bundle/http-setup.js"] : []),
    "../setup-env.js",
  ],
})
