import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { TypeDocOptions } from "typedoc"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import generateReference from "../generate-reference.js"

let root: string
let options: Partial<TypeDocOptions>

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  root = mkdtempSync(path.join(tmpdir(), "references-"))
  writeFileSync(path.join(root, "index.ts"), "export const size: number = 1")
  writeFileSync(
    path.join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { types: [] }, files: ["index.ts"] })
  )
  options = {
    entryPoints: [path.join(root, "index.ts")],
    tsconfig: path.join(root, "tsconfig.json"),
    readme: "none",
    logLevel: "None",
    json: path.join(root, "test.json"),
    out: path.join(root, "docs"),
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

describe("generateReference", { timeout: 30000 }, () => {
  it("generates the JSON file", async () => {
    await generateReference({
      options,
      referenceName: "test",
      outputType: "json",
    })

    expect(
      JSON.parse(readFileSync(options.json!, "utf-8")).children
    ).toMatchObject([{ name: "size" }])
    expect(existsSync(options.out!)).toBe(false)
  })

  it("generates the documentation", async () => {
    await generateReference({
      options,
      referenceName: "test",
      outputType: "doc",
      startLog: false,
    })

    expect(existsSync(path.join(options.out!, "index.html"))).toBe(true)
    expect(existsSync(options.json!)).toBe(false)
    expect(console.log).not.toHaveBeenCalled()
  })

  it("throws without options", async () => {
    await expect(
      generateReference({ referenceName: "test", outputType: "json" })
    ).rejects.toThrow("Options for test don't exist")
  })

  it.each([
    ["json", "a json file. Please add an `json` option"],
    ["doc", "an out file. Please add an `out` option"],
  ] as const)("throws without an output path for %s", async (type, message) => {
    await expect(
      generateReference({
        options: {},
        referenceName: "test",
        outputType: type,
      })
    ).rejects.toThrow(message)
  })

  it("throws if Typedoc fails", async () => {
    writeFileSync(path.join(root, "index.ts"), "export const size: string = 1")

    await expect(
      generateReference({ options, referenceName: "test", outputType: "json" })
    ).rejects.toThrow("Generating reference for test failed")
  })
})
