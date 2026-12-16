const { TestEnvironment } = require("jest-environment-node")

/**
 * Tells the harness whether the current test failed, so a cluster can keep
 * its artifacts (journal, engine tables, node logs) only when it did.
 */
class E2EEnvironment extends TestEnvironment {
  async handleTestEvent(event) {
    if (event.name === "test_start") {
      this.global.__E2E_TEST__ = { name: fullName(event.test), failed: false }
    }
    if (event.name === "test_fn_failure" || event.name === "hook_failure") {
      if (this.global.__E2E_TEST__) {
        this.global.__E2E_TEST__.failed = true
      }
    }
  }
}

function fullName(test) {
  const names = []
  for (let block = test; block; block = block.parent) {
    if (block.name && block.name !== "ROOT_DESCRIBE_BLOCK") {
      names.unshift(block.name)
    }
  }
  return names.join(" > ")
}

module.exports = E2EEnvironment
