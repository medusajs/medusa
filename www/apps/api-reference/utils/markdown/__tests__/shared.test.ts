import { describe, expect, test } from "vitest"
import { absolutizeLink, capitalize, oneLine } from "../shared"

describe("oneLine", () => {
  test("collapses new lines and trims the text", () => {
    expect(oneLine("  The cart's \n\n  ID.\n")).toBe("The cart's ID.")
  })
})

describe("capitalize", () => {
  test.each([
    ["cart", "Cart"],
    ["", ""],
  ])("capitalizes '%s'", (text, expected) => {
    expect(capitalize(text)).toBe(expected)
  })
})

describe("absolutizeLink", () => {
  const ctx = {
    area: "store",
    baseUrl: "https://docs.medusajs.com",
    basePath: "/api",
  } as const

  test("prefixes internal paths", () => {
    expect(absolutizeLink("/store/carts", ctx)).toBe(
      "https://docs.medusajs.com/api/store/carts"
    )
  })

  test.each(["#carts", "https://example.com"])(
    "returns %s unchanged",
    (url) => {
      expect(absolutizeLink(url, ctx)).toBe(url)
    }
  )
})
