const { Module } = require("@medusajs/framework/utils")

class ExampleService {
  value() {
    return process.env.FIXTURE_VALUE
  }
}

exports.default = Module("example", { service: ExampleService })
