import { describe, expect, test } from "vitest"
import { compareOperations, getMethodOrder } from "../sort-operations-utils"

describe("getMethodOrder", () => {
  test("orders get, post, delete, then other methods", () => {
    const methods = ["put", "delete", "post", "get"]
    expect(
      methods.sort((a, b) => getMethodOrder(a) - getMethodOrder(b))
    ).toEqual(["get", "post", "delete", "put"])
  })
})

describe("compareOperations", () => {
  test("sorts by method, then by summary", () => {
    const operations = [
      { method: "delete", summary: "Delete a Cart" },
      { method: "post", summary: "Update a Cart" },
      { method: "post", summary: "Create a Cart" },
      { method: "get", summary: "List Carts" },
    ]
    operations.sort((a, b) =>
      compareOperations({
        httpMethodA: a.method,
        httpMethodB: b.method,
        summaryA: a.summary,
        summaryB: b.summary,
      })
    )
    expect(operations.map(({ summary }) => summary)).toEqual([
      "List Carts",
      "Create a Cart",
      "Update a Cart",
      "Delete a Cart",
    ])
  })
})
