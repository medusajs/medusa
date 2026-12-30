import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockReadSpecFromBinding = vi.fn()
const mockFetch = vi.fn()

vi.mock("../read-spec-from-binding", () => ({
  readSpecFromBinding: (url: string) => mockReadSpecFromBinding(url),
}))

import readSpecDocument from "../read-spec-document"

const url = "https://assets.medusajs.com/specs/store.yaml"
const yaml = "get:\n  operationId: GetCarts\n"
const document = { get: { operationId: "GetCarts" } }
let dir: string

beforeEach(() => {
  mockReadSpecFromBinding.mockReset().mockResolvedValue(null)
  mockFetch.mockReset()
  vi.stubGlobal("fetch", mockFetch)
  dir = mkdtempSync(path.join(tmpdir(), "read-spec-document-"))
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true })
})

describe("readSpecDocument", () => {
  test("parses the spec from the binding without fetching it", async () => {
    mockReadSpecFromBinding.mockResolvedValue(yaml)
    expect(await readSpecDocument(url)).toEqual(document)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("fetches the spec when it isn't in the binding", async () => {
    mockFetch.mockResolvedValue(new Response(yaml))
    expect(await readSpecDocument(url)).toEqual(document)
    expect(mockFetch).toHaveBeenCalledWith(url)
  })

  test("throws when the spec can't be fetched", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 404 }))
    await expect(readSpecDocument(url)).rejects.toThrow(
      `Failed to fetch spec: ${url} (404)`
    )
  })

  test("reads the spec from the file system", async () => {
    const filePath = path.join(dir, "store.yaml")
    writeFileSync(filePath, yaml)
    expect(await readSpecDocument(filePath)).toEqual(document)
  })

  test("throws when the file doesn't exist", async () => {
    const filePath = path.join(dir, "missing.yaml")
    await expect(readSpecDocument(filePath)).rejects.toThrow(
      `Spec file not found: ${filePath}`
    )
  })
})
