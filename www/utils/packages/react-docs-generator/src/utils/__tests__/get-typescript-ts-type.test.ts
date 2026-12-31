import ts from "typescript"
import { describe, expect, it } from "vitest"
import { getTypescriptTsType } from "../get-typescript-ts-type.js"

const FILE_NAME = "/file.ts"

function getTsType(type: string, asLink = false) {
  const options: ts.CompilerOptions = { strict: true, types: [] }
  const host = ts.createCompilerHost(options)
  const { getSourceFile } = host
  host.getSourceFile = (name, ...args) =>
    name === FILE_NAME
      ? ts.createSourceFile(
          name,
          `interface Item { id: string }\ntype Test = ${type}`,
          ts.ScriptTarget.ES2021
        )
      : getSourceFile.call(host, name, ...args)
  const program = ts.createProgram([FILE_NAME], options, host)
  const alias = program
    .getSourceFile(FILE_NAME)!
    .statements.find(ts.isTypeAliasDeclaration)!
  const resolvedType = program.getTypeChecker().getTypeAtLocation(alias.name)

  return getTypescriptTsType(
    (asLink
      ? { links: { type: resolvedType } }
      : { type: resolvedType }) as unknown as ts.Symbol
  )
}

describe("getTypescriptTsType", () => {
  it.each(["string", "number", "void", "any", "never", "null", "undefined"])(
    "converts %s",
    (type) => {
      expect(getTsType(type)).toEqual({ name: type })
    }
  )

  it.each([
    [`"small"`, `"small"`],
    ["10", "10"],
    ["true", "true"],
  ])("converts the literal %s", (type, value) => {
    expect(getTsType(type)).toEqual({ name: "literal", value })
  })

  it("converts unions and puts undefined last", () => {
    expect(getTsType(`undefined | string | 1`)).toEqual({
      name: "union",
      raw: undefined,
      elements: [
        { name: "string" },
        { name: "literal", value: "1" },
        { name: "undefined" },
      ],
    })
  })

  it("converts intersections", () => {
    expect(getTsType("string[] & Set<number>")).toEqual({
      name: "intersection",
      raw: undefined,
      elements: [
        { name: "Array", raw: undefined, elements: [{ name: "string" }] },
        { name: "Set", raw: undefined, elements: [{ name: "number" }] },
      ],
    })
  })

  it("stops converting nested types after three levels", () => {
    expect(getTsType("string[][][][]")).toEqual({
      name: "Array",
      elements: [
        {
          name: "Array",
          elements: [{ name: "Array", elements: undefined }],
        },
      ],
    })
  })

  it("reads the type from the symbol's links", () => {
    expect(getTsType("string", true)).toEqual({ name: "string" })
  })

  it.each(["unknown", "Item", "Item | (() => void)", "Item & { a: string }"])(
    "returns null for %s",
    (type) => {
      expect(getTsType(type)).toBeNull()
    }
  )

  it("returns null without a type", () => {
    expect(getTypescriptTsType(undefined)).toBeNull()
    expect(getTypescriptTsType({} as ts.Symbol)).toBeNull()
  })
})
