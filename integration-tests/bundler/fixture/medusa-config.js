const { defineConfig } = require("@medusajs/framework/utils")

if (process.env.FIXTURE_PROFILE !== "minimal") {
  require("fixture-plugin")
}

module.exports = defineConfig({
  admin: { disable: true },
  projectConfig: {
    databaseUrl:
      process.env.DATABASE_URL || "postgres://localhost/bundler_fixture",
    databaseDriverOptions: { connection: { ssl: false } },
    redisUrl: process.env.REDIS_URL,
    http: {
      storeCors: "http://localhost:8000",
      adminCors: "http://localhost:9000",
      authCors: "http://localhost:9000",
      jwtSecret: "fixture-jwt",
      cookieSecret: "fixture-cookie",
    },
  },
  ...(process.env.FIXTURE_PROFILE === "minimal"
    ? {}
    : {
        modules: [
          { resolve: "./src/modules/example" },
          { resolve: "./src/modules/lifecycle" },
          ...(process.env.FIXTURE_FILES
            ? [
                {
                  resolve: "@medusajs/medusa/file",
                  options: {
                    providers: [
                      {
                        resolve: "@medusajs/medusa/file-local",
                        id: "fixture",
                        options: {
                          upload_dir: process.env.FIXTURE_FILES,
                          backend_url: "http://fixture.test/uploads",
                        },
                      },
                    ],
                  },
                },
              ]
            : []),
          ...(process.env.REDIS_URL
            ? [
                {
                  resolve: "@medusajs/medusa/event-bus-redis",
                  options: { redisUrl: process.env.REDIS_URL },
                },
              ]
            : []),
        ],
        plugins: [
          { resolve: "fixture-plugin", options: {} },
          { resolve: "fixture-rewards", options: { pointsMultiplier: 2 } },
        ],
        bundle: { include: ["resources/*.bin"] },
      }),
})
