import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockLoadReferenceFromBinding = vi.fn()
const mockFetchFromAssetsBinding = vi.fn()
const mockFetch = vi.fn()
const mockReadFile = vi.hoisted(() => vi.fn())

vi.mock("../load-reference-from-binding", () => ({
  loadReferenceFromBinding: (key: string) => mockLoadReferenceFromBinding(key),
}))
vi.mock("../fetch-from-assets-binding", () => ({
  fetchFromAssetsBinding: (url: string) => mockFetchFromAssetsBinding(url),
}))
vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs")>()
  const promises = { ...actual.promises, readFile: mockReadFile }
  return { ...actual, promises, default: { ...actual, promises } }
})

import { fetchMdxContent } from "../fetch-mdx-content"

const baseUrl = "https://docs.medusajs.com/resources"

beforeEach(() => {
  mockLoadReferenceFromBinding.mockReset().mockResolvedValue(null)
  mockFetchFromAssetsBinding.mockReset().mockResolvedValue(null)
  mockFetch.mockReset()
  mockReadFile.mockReset()
  vi.stubGlobal("fetch", mockFetch)
  vi.stubEnv("CLOUDFLARE_ENV", undefined)
  vi.stubEnv("REFERENCES_R2_BASE_URL", "https://assets.medusajs.com/resources")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe.each([
  {
    type: "references",
    file: "/www/apps/resources/references/cart/page.json",
    mockBinding: mockLoadReferenceFromBinding,
    bindingKey: "resources/references/cart/page.json",
    url: "https://assets.medusajs.com/resources/references/cart/page.json",
    localPath: path.join(process.cwd(), "references/cart/page.json"),
  },
  {
    type: "app pages",
    file: "/www/apps/resources/app/recipes/page.mdx",
    mockBinding: mockFetchFromAssetsBinding,
    bindingKey: `${baseUrl}/raw-mdx/recipes/page.mdx`,
    url: `${baseUrl}/raw-mdx/recipes/page.mdx`,
    localPath: path.join(process.cwd(), "app/recipes/page.mdx"),
  },
])("$type", ({ file, mockBinding, bindingKey, url, localPath }) => {
  test("loads the content from the binding", async () => {
    mockBinding.mockResolvedValue("content")
    expect(await fetchMdxContent(baseUrl, file)).toBe("content")
    expect(mockBinding).toHaveBeenCalledWith(bindingKey)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("fetches the content on Cloudflare", async () => {
    vi.stubEnv("CLOUDFLARE_ENV", "production")
    mockFetch.mockResolvedValue(new Response("content"))
    expect(await fetchMdxContent(baseUrl, file)).toBe("content")
    expect(mockFetch).toHaveBeenCalledWith(url)
  })

  test("returns null when the content can't be fetched", async () => {
    vi.stubEnv("CLOUDFLARE_ENV", "production")
    mockFetch.mockResolvedValue(new Response("", { status: 404 }))
    expect(await fetchMdxContent(baseUrl, file)).toBeNull()
  })

  test("reads the content from the file system outside Cloudflare", async () => {
    mockReadFile.mockResolvedValue("content")
    expect((await fetchMdxContent(baseUrl, file))?.trim()).toBe("content")
    expect(mockReadFile).toHaveBeenCalledWith(localPath, "utf-8")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("returns null when the file doesn't exist", async () => {
    mockReadFile.mockRejectedValue(new Error("Not found"))
    expect(await fetchMdxContent(baseUrl, file)).toBeNull()
  })
})
