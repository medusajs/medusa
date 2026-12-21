import { afterEach, describe, expect, it } from "vitest"

import {
  expandDottedKeys,
  parsePrefixedQueryParams,
} from "../parse-prefixed-query-params"

describe("expandDottedKeys", () => {
  afterEach(() => {
    delete (Object.prototype as any).method
    delete (Object.prototype as any).body
  })

  it("expands dotted keys into nested objects", () => {
    expect(
      expandDottedKeys({ q: "shirt", "location_levels.location_id": ["x"] })
    ).toEqual({ q: "shirt", location_levels: { location_id: ["x"] } })
  })

  it.each([
    "__proto__.method",
    "a.__proto__.method",
    "constructor.prototype.method",
    "__proto__",
  ])("drops the unsafe key %s", (key) => {
    const result = expandDottedKeys({ [key]: "DELETE", q: "shirt" })

    expect(result).toEqual({ q: "shirt" })
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
    expect(({} as any).method).toBeUndefined()
  })
})

describe("parsePrefixedQueryParams", () => {
  afterEach(() => {
    delete (Object.prototype as any).method
    delete (Object.prototype as any).body
  })

  it("does not pollute Object.prototype from URL params", () => {
    const searchParams = new URLSearchParams({
      "p___proto__.method": "POST",
      "p___proto__.body": JSON.stringify({ email: "a@b.c" }),
      p_q: "shirt",
    })

    expect(parsePrefixedQueryParams(searchParams, "p")).toEqual({ q: "shirt" })
    expect(({} as any).method).toBeUndefined()
    expect(({} as any).body).toBeUndefined()
  })
})
