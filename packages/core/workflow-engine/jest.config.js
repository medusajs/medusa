const defineJestConfig = require("../../../define_jest_config")

module.exports = defineJestConfig({
  moduleNameMapper: {
    // The Postgres tests run the workflows module's migrations against a
    // stand-in, see integration-tests/utils/migrations.ts.
    "^@medusajs/framework/mikro-orm/migrations$":
      "<rootDir>/integration-tests/utils/migration-stub.ts",
  },
})
