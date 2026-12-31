import { describe, expect, test, vi } from "vitest"

vi.mock("../api-ref-paths", () => ({
  apiRefRedirects: {
    store: {
      carts_getcartsid: "/store/carts/get-a-cart",
      authentication: "/store/authentication",
    },
    admin: { authentication: "/admin/authentication" },
  },
}))

import { resolveApiRefDocUrl } from "../resolve-doc-url"

describe("resolveApiRefDocUrl", () => {
  test.each([
    "https://docs.medusajs.com/api/store#carts_getcartsid",
    "https://docs.medusajs.com/v2/api/store#carts_getcartsid",
    "http://docs.medusajs.com/api/store#carts_getcartsid",
  ])("resolves the absolute link %s", (url) => {
    expect(resolveApiRefDocUrl(url, "admin")).toBe("/store/carts/get-a-cart")
  })

  test("resolves relative anchors in the current area", () => {
    expect(resolveApiRefDocUrl("#authentication", "store")).toBe(
      "/store/authentication"
    )
    expect(resolveApiRefDocUrl("#authentication", "admin")).toBe(
      "/admin/authentication"
    )
  })

  test.each([
    "#unknown",
    "https://docs.medusajs.com/api/store#unknown",
    "https://docs.medusajs.com/api/store",
    "https://docs.medusajs.com/learn#authentication",
    "https://example.com/api/store#authentication",
    "/store/carts",
  ])("returns %s unchanged", (url) => {
    expect(resolveApiRefDocUrl(url, "store")).toBe(url)
  })
})
