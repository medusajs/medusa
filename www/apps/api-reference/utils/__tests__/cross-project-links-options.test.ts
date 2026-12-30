import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const loadOptions = async () =>
  (await import("../cross-project-links-options.mjs")).crossProjectLinksOptions

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", "test")
  vi.stubEnv("VERCEL_ENV", undefined)
  vi.stubEnv("CLOUDFLARE_ENV", undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("crossProjectLinksOptions", () => {
  test("reads the project URLs from the environment", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://docs.medusajs.com")
    vi.stubEnv("NEXT_PUBLIC_CLOUD_URL", "https://cloud.example.com")
    const options = await loadOptions()
    expect(options.baseUrl).toBe("https://docs.medusajs.com")
    expect(options.projectUrls.cloud.url).toBe("https://cloud.example.com")
  })

  test("doesn't use the base URL in development", async () => {
    expect((await loadOptions()).useBaseUrl).toBe(false)
  })

  test.each([
    ["NODE_ENV", "production"],
    ["VERCEL_ENV", "production"],
    ["CLOUDFLARE_ENV", "1"],
  ])("uses the base URL when %s is %s", async (name, value) => {
    vi.stubEnv(name, value)
    expect((await loadOptions()).useBaseUrl).toBe(true)
  })
})
