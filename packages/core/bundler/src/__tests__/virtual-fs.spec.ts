import { execFileSync } from "child_process"
import { RUNTIME_VIRTUAL_FS } from "../runtime/virtual-fs"

describe("embedded package assets", () => {
  it("preserves binary and multibyte content across reads and stat calls", () => {
    // The launcher patches the process-wide fs, so run it outside Jest.
    execFileSync(process.execPath, [
      "-e",
      `
      const fs = require("node:fs")
      const assert = require("node:assert/strict")
      const path = require("node:path")
      const __medusaPathToKey = (file) => path.relative(process.cwd(), file).split(path.sep).join("/")
      ${RUNTIME_VIRTUAL_FS}
      __medusaInstallVirtualFs({ assets: [] }, {
        "assets/logo": { base64: "/wA=" },
        "assets/text": "café"
      })
      fs.readFileSync("assets/logo").fill(0)
      assert.equal(fs.readFileSync("assets/logo", { encoding: "hex" }), "ff00")
      assert.equal(fs.statSync("assets/logo").size, 2)
      assert.equal(fs.statSync("assets/text").size, 5)
      assert.equal(fs.readFileSync("assets/text", "base64"), "Y2Fmw6k=")
      assert.equal(fs.lstatSync("assets/absent", { throwIfNoEntry: false }), undefined)
      assert.throws(() => fs.statSync("assets/absent"), { code: "ENOENT" })
      `,
    ])
  })
})

describe("bundle.include hint", () => {
  it("shows the hint once in the stack of a failed read", () => {
    execFileSync(process.execPath, [
      "-e",
      `
      const fs = require("node:fs")
      const assert = require("node:assert/strict")
      const path = require("node:path")
      const __medusaPathToKey = (file) => "app:" + path.basename(file)
      ${RUNTIME_VIRTUAL_FS}
      __medusaInstallVirtualFs({}, {})
      const check = (error) => {
        assert.equal(error.code, "ENOENT")
        assert.equal(error.stack.split("add it to bundle.include").length - 1, 1, error.stack)
        return true
      }
      assert.throws(() => fs.readFileSync("medusa-absent-file"), check)
      assert.throws(() => fs.openSync("medusa-absent-file"), check)
      fs.readFile("medusa-absent-file", check)
      fs.promises.readFile("medusa-absent-file").then(assert.fail, check)
      `,
    ])
  })
})
