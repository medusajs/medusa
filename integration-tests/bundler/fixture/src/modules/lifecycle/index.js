require("./initialize")
const fs = require("node:fs")
const { Module } = require("@medusajs/framework/utils")

function record(phase) {
  if (process.env.LIFECYCLE_LOG) {
    fs.appendFileSync(process.env.LIFECYCLE_LOG, `${phase}\n`)
  }
}

class LifecycleService {
  __hooks = {
    onApplicationStart: async () => record("start"),
    onApplicationPrepareShutdown: async () => record("prepare"),
    onApplicationShutdown: async () => record("shutdown"),
  }
}

exports.default = Module("fixtureLifecycle", {
  service: LifecycleService,
  loaders: [async () => record("loader")],
})
