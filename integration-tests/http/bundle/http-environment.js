const { TestEnvironment } = require("jest-environment-node")
const { createRequire } = require("node:module")
const path = require("node:path")

module.exports = class extends TestEnvironment {
  constructor(...args) {
    super(...args)
    // The ORM and specs both use instanceof Date across the Jest VM boundary.
    this.global.Date = Date
    this.global.process.env = process.env
    this.global.loadApp = (name, jest) => {
      globalThis.jest = jest
      globalThis.console = this.global.console
      globalThis.fetch = (...args) => this.global.fetch(...args)
      const entry = path.join(
        process.env.HTTP_BUNDLE,
        name,
        ".medusa/server/medusa-bundle.main.js"
      )
      const native = createRequire(entry)
      const bundle = native(entry)
      const framework = "@medusajs/framework"
      if (
        native.cache[native.resolve(framework)]?.exports.container ===
        bundle.require(framework).container
      ) {
        throw Error("Framework loaded from disk")
      }
      const loader = "@medusajs/medusa/loaders/index"
      const bundled = bundle.require(loader).default
      if (
        native(loader).default !== bundled ||
        native.cache[native.resolve(loader)]?.exports.default === bundled
      ) {
        throw Error("HTTP server did not use bundled loaders")
      }
      return bundle
    }
  }
}
