import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockFetchFromAssetsBinding = vi.fn()
const mockFetch = vi.fn()
const mockReadFile = vi.hoisted(() => vi.fn())

vi.mock("../fetch-from-assets-binding", () => ({
  fetchFromAssetsBinding: (url: string) => mockFetchFromAssetsBinding(url),
}))
vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs")>()
  const promises = { ...actual.promises, readFile: mockReadFile }
  return { ...actual, promises, default: { ...actual, promises } }
})

import { fetchRawMdx } from "../fetch-raw-mdx"

const baseUrl = "https://docs.medusajs.com/cloud/raw-mdx/first/second"
const fetchPage = async () =>
  fetchRawMdx("https://docs.medusajs.com", "/cloud", ["first", "second"])

beforeEach(() => {
  mockFetchFromAssetsBinding.mockReset().mockResolvedValue(null)
  mockFetch.mockReset()
  mockReadFile.mockReset()
  vi.stubGlobal("fetch", mockFetch)
  vi.stubEnv("CLOUDFLARE_ENV", undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("fetchRawMdx", () => {
  test("prefers the override file", async () => {
    mockFetchFromAssetsBinding.mockResolvedValue("override")
    expect(await fetchPage()).toEqual({ content: "override", isOverride: true })
    expect(mockFetchFromAssetsBinding).toHaveBeenCalledOnce()
    expect(mockFetchFromAssetsBinding).toHaveBeenCalledWith(
      `${baseUrl}/_md-content.mdx`
    )
  })

  test("falls back to the page file", async () => {
    mockFetchFromAssetsBinding.mockImplementation(async (url: string) =>
      url.endsWith("/page.mdx") ? "page" : null
    )
    mockReadFile.mockRejectedValue(new Error("Not found"))
    expect(await fetchPage()).toEqual({ content: "page", isOverride: false })
  })

  test("fetches the public URL on Cloudflare", async () => {
    vi.stubEnv("CLOUDFLARE_ENV", "1")
    mockFetch.mockImplementation(async (url: string) =>
      url === `${baseUrl}/page.mdx`
        ? new Response("page")
        : new Response("missing", { status: 404 })
    )
    expect(await fetchPage()).toEqual({ content: "page", isOverride: false })
    expect(mockReadFile).not.toHaveBeenCalled()
  })

  test("reads from the file system outside Cloudflare", async () => {
    const appDir = path.join(process.cwd(), "app", "first", "second")
    mockReadFile.mockImplementation(async (filePath: string) => {
      if (filePath === path.join(appDir, "page.mdx")) {
        return "page"
      }
      throw new Error("Not found")
    })
    expect(await fetchPage()).toEqual({ content: "page", isOverride: false })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("returns null when the page doesn't exist", async () => {
    mockReadFile.mockRejectedValue(new Error("Not found"))
    expect(await fetchPage()).toBeNull()
  })
})
