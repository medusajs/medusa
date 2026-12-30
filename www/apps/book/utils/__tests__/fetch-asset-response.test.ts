import { beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockGetCloudflareContext = vi.fn()

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options: unknown) => mockGetCloudflareContext(options),
}))

import { fetchAssetResponse } from "../fetch-asset-response"

const url = "https://docs.medusajs.com/llms-full.txt"

beforeEach(() => {
  mockGetCloudflareContext.mockReset()
})

describe("fetchAssetResponse", () => {
  test("returns the response without reading its body", async () => {
    const response = new Response("content")
    const fetch = vi.fn().mockResolvedValue(response)
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch } } })
    expect(await fetchAssetResponse(url)).toBe(response)
    expect(response.bodyUsed).toBe(false)
    expect(fetch).toHaveBeenCalledWith(url)
  })

  test("returns null when the asset doesn't exist", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("", { status: 404 }))
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch } } })
    expect(await fetchAssetResponse(url)).toBeNull()
  })

  test("returns null when the binding isn't configured", async () => {
    mockGetCloudflareContext.mockResolvedValue({ env: {} })
    expect(await fetchAssetResponse(url)).toBeNull()
  })

  test("returns null outside Cloudflare", async () => {
    mockGetCloudflareContext.mockRejectedValue(new Error("No context"))
    expect(await fetchAssetResponse(url)).toBeNull()
  })
})
