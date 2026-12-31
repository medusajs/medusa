import ts from "typescript"
import { describe, expect, it } from "vitest"
import { findNamed, parseSource } from "../../../__tests__/project.js"
import TypesHelper from "../types.js"

const getTypes = (type: string) => {
  const { sourceFile, checker } = parseSource(`type A = ${type}`)
  const itemType = checker.getTypeAtLocation(
    findNamed(sourceFile, "A")
  ) as ts.UnionOrIntersectionType

  return {
    checker,
    types: itemType.types,
    helper: new TypesHelper({ checker }),
  }
}

describe("cleanUpTypes", () => {
  it.each([
    ["string | null | undefined", ["string"]],
    ["string | boolean", ["string", "false"]],
    ["string | RegExp", ["string"]],
    ["number | RegExp", ["number", "RegExp"]],
    ["string | Date", ["Date"]],
    ["string | Date | number", ["string", "number", "Date"]],
    [`"a" | "b" | (string & {})`, [`"a"`, `"b"`]],
  ])("cleans up %s", (type, expected) => {
    const { checker, types, helper } = getTypes(type)

    expect(
      helper.cleanUpTypes(types).map((item) => checker.typeToString(item))
    ).toEqual(expected)
  })
})

describe("cleanUpIntersectionTypes", () => {
  it.each([
    ["Record<string, unknown> & { id: string }", ["{ id: string; }"]],
    [
      "Record<string, number> & { id: number }",
      ["Record<string, number>", "{ id: number; }"],
    ],
  ])("cleans up %s", (type, expected) => {
    const { checker, types, helper } = getTypes(type)

    expect(
      helper
        .cleanUpIntersectionTypes(types)
        .map((item) => checker.typeToString(item))
    ).toEqual(expected)
  })
})

describe("getTypeName", () => {
  it("retrieves the name of symbols, literals, and intrinsic types", () => {
    const { types, helper } = getTypes(`"id" | number | Date`)

    expect(types.map((type) => helper.getTypeName(type)).sort()).toEqual([
      "Date",
      "id",
      "number",
    ])
  })
})

describe("areTypesEqual", () => {
  it("compares the types' identity", () => {
    const { types, helper } = getTypes("string | number")

    expect(helper.areTypesEqual(types[0], types[0])).toBe(true)
    expect(helper.areTypesEqual(types[0], types[1])).toBe(false)
  })
})
