import { describe, expect, it } from "vitest"
import { checkArraySameElms } from "../array-same-elms"

describe("checkArraySameElms", () => {
  it.each([
    [[], [], true],
    [[1, "a"], [1, "a"], true],
    [[1, 2], [2, 1], false],
    [[1], [1, 2], false],
    [[{}], [{}], false],
  ])("compares %j and %j", (arr1, arr2, expected) => {
    expect(checkArraySameElms(arr1, arr2)).toBe(expected)
  })
})
