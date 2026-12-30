import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("../../config", () => ({
  config: { baseUrl: "https://docs.medusajs.com" },
}))

import getUrl from "../get-url"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getUrl", () => {
  test("builds an absolute URL with the base path", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/api")
    expect(getUrl("/store/carts")).toBe(
      "https://docs.medusajs.com/api/store/carts"
    )
  })
})
