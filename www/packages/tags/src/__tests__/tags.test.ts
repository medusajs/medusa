import { describe, expect, it, vi } from "vitest"

// mock data
const mockCart = vi.hoisted(() => [{ title: "Cart", path: "/cart" }])

vi.mock("../tags/index.js", () => ({
  cart: mockCart,
}))

import { getAllTags, getTagItems } from "../utils/tags.js"

describe("tags", () => {
  it("returns the items of a tag", () => {
    expect(getTagItems("cart")).toBe(mockCart)
    expect(getAllTags().cart).toBe(mockCart)
  })

  it.each(["missing", "toString"])("returns undefined for %s", (name) => {
    expect(getTagItems(name)).toBeUndefined()
  })
})
