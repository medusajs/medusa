import { beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockGetCloudflareContext = vi.fn()

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options: unknown) => mockGetCloudflareContext(options),
}))

import { loadReferenceFromBinding } from "../load-reference-from-binding"

const key = "resources/references/cart/page.json"

beforeEach(() => {
  mockGetCloudflareContext.mockReset()
})

describe("loadReferenceFromBinding", () => {
  test("returns the content from the binding", async () => {
    const get = vi.fn().mockResolvedValue({ text: async () => "content" })
    mockGetCloudflareContext.mockResolvedValue({
      env: { REFERENCES_R2_BUCKET: { get } },
    })
    expect(await loadReferenceFromBinding(key)).toBe("content")
    expect(get).toHaveBeenCalledWith(key)
    expect(mockGetCloudflareContext).toHaveBeenCalledWith({ async: true })
  })

  test("returns null when the reference doesn't exist", async () => {
    const get = vi.fn().mockResolvedValue(null)
    mockGetCloudflareContext.mockResolvedValue({
      env: { REFERENCES_R2_BUCKET: { get } },
    })
    expect(await loadReferenceFromBinding(key)).toBeNull()
  })

  test("returns null when the binding isn't configured", async () => {
    mockGetCloudflareContext.mockResolvedValue({ env: {} })
    expect(await loadReferenceFromBinding(key)).toBeNull()
  })

  test("returns null outside Cloudflare", async () => {
    mockGetCloudflareContext.mockRejectedValue(new Error("No context"))
    expect(await loadReferenceFromBinding(key)).toBeNull()
  })

  test("returns null when the binding fails", async () => {
    const get = vi.fn().mockRejectedValue(new Error("Failed"))
    mockGetCloudflareContext.mockResolvedValue({
      env: { REFERENCES_R2_BUCKET: { get } },
    })
    expect(await loadReferenceFromBinding(key)).toBeNull()
  })
})
