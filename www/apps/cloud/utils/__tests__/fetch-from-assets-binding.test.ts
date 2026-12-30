import { beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockGetCloudflareContext = vi.fn()

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options: unknown) => mockGetCloudflareContext(options),
}))

import { fetchFromAssetsBinding } from "../fetch-from-assets-binding"

const url = "https://docs.medusajs.com/raw-mdx/page.mdx"

beforeEach(() => {
  mockGetCloudflareContext.mockReset()
})

describe("fetchFromAssetsBinding", () => {
  test("returns the content from the binding", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("content"))
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch } } })
    expect(await fetchFromAssetsBinding(url)).toBe("content")
    expect(fetch).toHaveBeenCalledWith(url)
    expect(mockGetCloudflareContext).toHaveBeenCalledWith({ async: true })
  })

  test("returns null when the asset doesn't exist", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response("missing", { status: 404 }))
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch } } })
    expect(await fetchFromAssetsBinding(url)).toBeNull()
  })

  test("returns null when the binding isn't configured", async () => {
    mockGetCloudflareContext.mockResolvedValue({ env: {} })
    expect(await fetchFromAssetsBinding(url)).toBeNull()
  })

  test("returns null outside Cloudflare", async () => {
    mockGetCloudflareContext.mockRejectedValue(new Error("No context"))
    expect(await fetchFromAssetsBinding(url)).toBeNull()
  })

  test("returns null when the binding fails", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("Failed"))
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch } } })
    expect(await fetchFromAssetsBinding(url)).toBeNull()
  })
})
