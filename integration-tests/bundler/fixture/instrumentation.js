const fs = require("node:fs")
const { registerOtel } = require("@medusajs/medusa")

exports.register = function register() {
  const record = (name) => fs.appendFileSync(process.env.TRACE_LOG, `${name}\n`)
  record("registered")
  registerOtel({
    serviceName: "bundler-fixture",
    instrument: { http: true },
    autoDetectResources: false,
    exporter: {
      export(spans, done) {
        for (const span of spans) {
          if (span.name === "route handler: /exercise") {
            record("exercise")
          }
        }
        done({ code: 0 })
      },
      async shutdown() {
        record("shutdown")
      },
    },
  })
}
