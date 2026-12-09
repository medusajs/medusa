import { mkdtempSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { canStartFromBundle } from "../start-bundle"

describe("starting from the bundle", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "medusa-cli-bundle-"))
  const bundle = path.join(dir, "medusa-bundle.js")
  const notABundle = path.join(dir, "other.js")

  beforeAll(() => {
    writeFileSync(bundle, '/* @medusajs/medusa bundle */\n"use strict"\n')
    writeFileSync(notABundle, "console.log('hi')\n")
  })

  it("starts from the bundle when its launcher supports the flags", () => {
    expect(canStartFromBundle(bundle, [])).toBe(true)
    expect(canStartFromBundle(bundle, ["-p", "8000", "--host=0.0.0.0"])).toBe(
      true
    )
  })

  it("runs the normal start for flags the launcher doesn't support", () => {
    expect(canStartFromBundle(bundle, ["--verbose"])).toBe(false)
    expect(canStartFromBundle(bundle, ["-p", "8000", "--types"])).toBe(false)
  })

  it("runs the normal start without a bundle", () => {
    expect(canStartFromBundle(path.join(dir, "missing.js"), [])).toBe(false)
    expect(canStartFromBundle(notABundle, [])).toBe(false)
  })
})
