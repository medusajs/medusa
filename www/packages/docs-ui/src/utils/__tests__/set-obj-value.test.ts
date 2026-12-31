import { describe, expect, it } from "vitest"
import setObjValue from "../set-obj-value"

describe("setObjValue", () => {
  it.each([
    ["id", {}, { id: 1 }],
    ["id", { id: 0 }, { id: 1 }],
    ["a.b.c", {}, { a: { b: { c: 1 } } }],
    ["a.b", { a: { c: 2 }, d: 3 }, { a: { b: 1, c: 2 }, d: 3 }],
  ])("sets the value at %s in %j", (path, obj, expected) => {
    expect(setObjValue({ obj, path, value: 1 })).toBe(obj)
    expect(obj).toEqual(expected)
  })

  it("throws an error when a parent isn't an object", () => {
    expect(() =>
      setObjValue({ obj: { a: "b" }, path: "a.c", value: 1 })
    ).toThrow("value of a is not an object")
  })
})
