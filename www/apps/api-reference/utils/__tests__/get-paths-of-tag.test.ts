import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockReadSpecDocument = vi.fn()
const mockDereference = vi.fn(async (options: unknown) => options)

vi.mock("next/cache", () => ({
  unstable_cache: (callback: unknown) => callback,
}))
vi.mock("@/generated/specs-tag-index.mjs", () => ({
  specsTagIndex: {
    store: { carts: ["store_carts.yaml", "store_carts_{id}.yaml"] },
  },
}))
vi.mock("@/utils/api-ref-paths", () => ({
  apiRefPaths: {
    store: {
      tags: {
        carts: {
          operations: {
            GetCartsId: { path: "/store/carts/get-a-cart", slug: "get-a-cart" },
          },
        },
      },
    },
  },
}))
vi.mock("../read-spec-document", () => ({
  default: (filePath: string) => mockReadSpecDocument(filePath),
}))
vi.mock("../dereference", () => ({
  default: (options: unknown) => mockDereference(options),
}))

import getPathsOfTag from "../get-paths-of-tag"

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("SPECS_R2_BASE_URL", undefined)
  mockReadSpecDocument.mockImplementation(async (filePath: string) =>
    filePath.endsWith("store_carts.yaml")
      ? { post: { operationId: "PostCarts" } }
      : { get: { operationId: "GetCartsId" } }
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getPathsOfTag", () => {
  test("adds the path and slug to known operations", async () => {
    await getPathsOfTag("carts", "store")
    expect(mockDereference).toHaveBeenCalledWith({
      basePath: path.join(process.cwd(), "specs", "store", "paths"),
      paths: [
        {
          operationPath: "/store/carts",
          post: { operationId: "PostCarts" },
        },
        {
          operationPath: "/store/carts/{id}",
          get: {
            operationId: "GetCartsId",
            "x-path": "/store/carts/get-a-cart",
            "x-slug": "get-a-cart",
          },
        },
      ],
    })
  })

  test("reads the specs from R2 when it's configured", async () => {
    vi.stubEnv("SPECS_R2_BASE_URL", "https://assets.medusajs.com")
    await getPathsOfTag("carts", "store")
    expect(mockReadSpecDocument).toHaveBeenCalledWith(
      "https://assets.medusajs.com/specs/store/paths/store_carts.yaml"
    )
  })

  test.each([
    ["unknown", "store"],
    ["carts", "admin"],
  ] as const)("returns no paths for tag %s in %s", async (tag, area) => {
    await getPathsOfTag(tag, area)
    expect(mockReadSpecDocument).not.toHaveBeenCalled()
    expect(mockDereference).toHaveBeenCalledWith(
      expect.objectContaining({ paths: [] })
    )
  })
})
