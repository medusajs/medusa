const { defineConfig } = require("@medusajs/framework/utils")
const { stylesheet } = require("fixture-theme")

module.exports = defineConfig({
  admin: { disable: true },
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL || "postgres://localhost/build",
    databaseDriverOptions: { connection: { ssl: false } },
    http: { jwtSecret: "test-secret", cookieSecret: "test-secret" },
  },
  plugins: [{ resolve: "fixture-theme", options: { stylesheet } }],
})
