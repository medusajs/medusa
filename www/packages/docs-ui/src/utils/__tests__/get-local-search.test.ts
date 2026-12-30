import { afterEach, describe, expect, it, vi } from "vitest"
import { getLocalSearch } from "../get-local-search"

const docs = [
  { id: "1", title: "Cart Module", description: "Manage orders" },
  { id: "2", title: "Order Module", description: "Manage products" },
]

afterEach(() => {
  vi.restoreAllMocks()
})

describe("getLocalSearch", () => {
  it("searches only the searchable fields", () => {
    const search = getLocalSearch({
      docs,
      searchableFields: ["title"],
      options: { storeFields: ["title"] },
    })
    expect(search?.search("cart")).toEqual([
      expect.objectContaining({ id: "1", title: "Cart Module" }),
    ])
    expect(search?.search("products")).toEqual([])
  })

  it("returns undefined when the documents can't be indexed", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(
      getLocalSearch({ docs: [docs[0], docs[0]], searchableFields: ["title"] })
    ).toBeUndefined()
    expect(warn).toHaveBeenCalledOnce()
  })
})
