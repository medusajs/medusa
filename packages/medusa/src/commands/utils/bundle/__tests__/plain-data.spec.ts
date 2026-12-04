import { isPlainData } from "../plain-data"

describe("isPlainData", () => {
  it("accepts JSON values nested any way", () => {
    const shared = { id: "prod" }
    expect(
      isPlainData({
        name: "product",
        count: 2,
        enabled: false,
        none: null,
        list: [1, "a", { nested: [true] }],
        first: shared,
        second: shared,
      })
    ).toBe(true)
    expect(isPlainData("text")).toBe(true)
    expect(isPlainData(Object.create(null))).toBe(true)
  })

  it("accepts an object property set to undefined", () => {
    expect(isPlainData({ value: undefined })).toBe(true)
  })

  it.each([
    ["a function nested in an object", { relationships: [{ fn: () => 1 }] }],
    ["a symbol value", { key: Symbol("key") }],
    ["a symbol key", { [Symbol("key")]: 1 }],
    ["a bigint", { size: BigInt(1) }],
    ["NaN", { ratio: NaN }],
    ["Infinity", [Infinity]],
    ["undefined in an array", [undefined]],
    ["a top-level undefined", undefined],
    ["a Date", { at: new Date(0) }],
    ["a RegExp", { matcher: /x/ }],
    ["a Map", { byId: new Map() }],
    ["a class instance", { value: new (class Config {})() }],
  ])("rejects %s", (_, value) => {
    expect(isPlainData(value)).toBe(false)
  })

  it("rejects a cycle", () => {
    const value: Record<string, unknown> = {}
    value.self = value
    expect(isPlainData(value)).toBe(false)
  })
})
