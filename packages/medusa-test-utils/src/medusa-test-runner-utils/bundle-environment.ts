// The Node test environment, adapted to running suites against a bundle (see
// `getTestBundleDirectory`). The bundle loads outside jest's sandbox, so the
// sandbox gets Node's `require`, the real `process.env` and the outer `Date`
// (dates the app returns are then `instanceof Date` in tests).
const NodeEnvironment = require("jest-environment-node").TestEnvironment

class BundleTestEnvironment extends NodeEnvironment {
  constructor(...args: any[]) {
    super(...args)
    this.global.__MEDUSA_NATIVE_REQUIRE__ = require
    // Globals the bundle defines (e.g. `PolicyOperation`) land here
    this.global.__MEDUSA_OUTER_GLOBAL__ = globalThis
    this.global.process.env = process.env
    this.global.Date = Date
    // The bundle calls the outer `fetch`: forward it to the sandbox's, so a
    // suite's `jest.spyOn(global, "fetch")` is hit
    this.realFetch = globalThis.fetch
    this.global.fetch = this.realFetch
    globalThis.fetch = (...fetchArgs: any[]) =>
      this.global.fetch(...fetchArgs)
  }

  async teardown() {
    globalThis.fetch = this.realFetch
    await super.teardown()
  }
}

module.exports = BundleTestEnvironment
