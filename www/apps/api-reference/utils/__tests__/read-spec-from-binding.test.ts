import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockGet = vi.fn()
const mockGetCloudflareContext = vi.fn()

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options: unknown) => mockGetCloudflareContext(options),
}))

import { readSpecFromBinding } from "../read-spec-from-binding"

const baseUrl = "https://assets.medusajs.com/api-reference"
const url = `${baseUrl}/specs/store/paths/store_carts.yaml`

beforeEach(() => {
  mockGet.mockReset()
  mockGetCloudflareContext.mockReset()
  mockGetCloudflareContext.mockResolvedValue({
    env: { SPECS_R2_BUCKET: { get: mockGet } },
  })
  vi.stubEnv("SPECS_R2_BASE_URL", baseUrl)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("readSpecFromBinding", () => {
  test("reads the spec using the URL's pathname as the key", async () => {
    mockGet.mockResolvedValue({ text: async () => "content" })
    expect(await readSpecFromBinding(url)).toBe("content")
    expect(mockGet).toHaveBeenCalledWith(
      "api-reference/specs/store/paths/store_carts.yaml"
    )
  })

  test("skips the binding when R2 isn't configured", async () => {
    vi.stubEnv("SPECS_R2_BASE_URL", undefined)
    expect(await readSpecFromBinding(url)).toBeNull()
    expect(mockGetCloudflareContext).not.toHaveBeenCalled()
  })

  test("skips the binding for URLs outside R2", async () => {
    expect(await readSpecFromBinding("/specs/store.yaml")).toBeNull()
    expect(mockGetCloudflareContext).not.toHaveBeenCalled()
  })

  test("returns null when the spec doesn't exist", async () => {
    mockGet.mockResolvedValue(null)
    expect(await readSpecFromBinding(url)).toBeNull()
  })

  test("returns null when the binding isn't configured", async () => {
    mockGetCloudflareContext.mockResolvedValue({ env: {} })
    expect(await readSpecFromBinding(url)).toBeNull()
  })

  test("returns null outside Cloudflare", async () => {
    mockGetCloudflareContext.mockRejectedValue(new Error("No context"))
    expect(await readSpecFromBinding(url)).toBeNull()
  })
})
