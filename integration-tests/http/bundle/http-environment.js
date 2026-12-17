const { TestEnvironment } = require("jest-environment-node")

module.exports = class extends TestEnvironment {
  constructor(...args) {
    super(...args)
    this.global.nativeRequire = require("node:module").createRequire(
      process.env.HTTP_BUNDLE
    )
    this.global.hostGlobal = globalThis
    this.global.process.env = process.env
    // Dates cross the Jest VM boundary in both directions: the ORM checks
    // inputs with instanceof Date and the specs use expect.any(Date).
    this.global.Date = Date
  }
}
