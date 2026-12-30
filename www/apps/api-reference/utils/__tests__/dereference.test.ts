// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { OpenAPI } from "types"
import dereference from "../dereference"

// mock functions
const mockFetch = vi.fn()

const cartYaml = "type: object\nproperties:\n  id:\n    type: string\n"
const cart = { type: "object", properties: { id: { type: "string" } } }
let dir: string

const getPath = () =>
  ({
    operationPath: "/store/carts",
    get: { schema: { $ref: "./Cart.yaml" } },
  }) as unknown as OpenAPI.ParsedPathItemObject

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal("fetch", mockFetch)
  dir = mkdtempSync(path.join(tmpdir(), "dereference-"))
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true })
})

describe("dereference", () => {
  test("returns an empty document without paths or schemas", async () => {
    const document = await dereference({ basePath: dir })
    expect(document.paths).toEqual({})
    expect(document.components?.schemas).toEqual({})
  })

  test("resolves references in paths from the file system", async () => {
    writeFileSync(path.join(dir, "Cart.yaml"), cartYaml)
    const document = await dereference({ basePath: dir, paths: [getPath()] })
    expect(document.paths).toEqual({
      "/store/carts": { get: { schema: cart } },
    })
  })

  test("resolves references in paths using fetch", async () => {
    mockFetch.mockResolvedValue(new Response(cartYaml))
    const document = await dereference({
      basePath: "https://assets.medusajs.com/paths",
      paths: [getPath()],
    })
    expect(mockFetch).toHaveBeenCalledWith(
      "https://assets.medusajs.com/paths/Cart.yaml"
    )
    expect(document.paths).toEqual({
      "/store/carts": { get: { schema: cart } },
    })
  })

  test("throws when a reference can't be fetched", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 500 }))
    await expect(
      dereference({
        basePath: "https://assets.medusajs.com/paths",
        paths: [getPath()],
      })
    ).rejects.toThrow()
  })

  test("adds named schemas and ignores unnamed ones", async () => {
    const document = await dereference({
      basePath: dir,
      schemas: [
        { ...cart, "x-schemaName": "Cart" },
        { type: "string" },
      ] as unknown as OpenAPI.SchemaObject[],
    })
    expect(document.components?.schemas).toEqual({
      Cart: { ...cart, "x-schemaName": "Cart" },
    })
  })

  test("keeps circular references", async () => {
    writeFileSync(
      path.join(dir, "Cart.yaml"),
      "type: object\nproperties:\n  parent:\n    $ref: ./Cart.yaml\n"
    )
    const document = await dereference({ basePath: dir, paths: [getPath()] })
    expect(JSON.stringify(document)).toContain("$ref")
  })
})
