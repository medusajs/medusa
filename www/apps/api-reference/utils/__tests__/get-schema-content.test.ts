import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockReadSpecFromBinding = vi.fn()
const mockDereference = vi.fn(async (options: unknown) => "dereferenced")
const mockFetch = vi.fn()

vi.mock("next/cache", () => ({
  unstable_cache: (callback: unknown) => callback,
}))
vi.mock("../read-spec-from-binding", () => ({
  readSpecFromBinding: (url: string) => mockReadSpecFromBinding(url),
}))
vi.mock("../dereference", () => ({
  default: (options: unknown) => mockDereference(options),
}))

import getSchemaContent from "../get-schema-content"

const baseUrl = "https://assets.medusajs.com/schemas"
const url = `${baseUrl}/Cart.yaml`
const yaml = "type: object\nx-schemaName: Cart\n"
const schema = { type: "object", "x-schemaName": "Cart" }
let dir: string

beforeEach(() => {
  vi.clearAllMocks()
  mockReadSpecFromBinding.mockResolvedValue(null)
  vi.stubGlobal("fetch", mockFetch)
  dir = mkdtempSync(path.join(tmpdir(), "get-schema-content-"))
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true })
})

describe("getSchemaContent", () => {
  test("returns the original and dereferenced schema from the binding", async () => {
    mockReadSpecFromBinding.mockResolvedValue(yaml)
    expect(await getSchemaContent(url, baseUrl)).toEqual({
      dereferencedDocument: "dereferenced",
      originalSchema: schema,
    })
    expect(mockDereference).toHaveBeenCalledWith({
      basePath: baseUrl,
      schemas: [schema],
    })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("fetches the schema when it isn't in the binding", async () => {
    mockFetch.mockResolvedValue(new Response(yaml))
    const { originalSchema } = await getSchemaContent(url, baseUrl)
    expect(originalSchema).toEqual(schema)
  })

  test("throws when the schema can't be fetched", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 404 }))
    await expect(getSchemaContent(url, baseUrl)).rejects.toThrow(
      `Failed to fetch schema: ${url} (404)`
    )
  })

  test("reads the schema from the file system", async () => {
    const filePath = path.join(dir, "Cart.yaml")
    writeFileSync(filePath, yaml)
    const { originalSchema } = await getSchemaContent(filePath, dir)
    expect(originalSchema).toEqual(schema)
  })

  test("throws when the file doesn't exist", async () => {
    const filePath = path.join(dir, "Missing.yaml")
    await expect(getSchemaContent(filePath, dir)).rejects.toThrow(
      `Schema file not found: ${filePath}`
    )
  })
})
