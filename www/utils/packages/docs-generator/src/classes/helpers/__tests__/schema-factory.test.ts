import { describe, expect, it } from "vitest"
import { findNamed, parseSource } from "../../../__tests__/project.js"
import SchemaFactory from "../schema-factory.js"

const getFactory = () => {
  const { sourceFile, checker } = parseSource(`
    type OperatorMap<T> = { $eq?: T }
    interface Filters {
      strings: OperatorMap<string | string[]>
      numbers: OperatorMap<number | null>
      booleans: OperatorMap<boolean>
      dates: OperatorMap<Date>
    }
  `)

  return {
    factory: new SchemaFactory({ checker }),
    getType: (name: string) =>
      checker.getTypeAtLocation(findNamed(sourceFile, name)),
  }
}

describe("tryGetSchema", () => {
  it("retrieves a schema by its name or title", () => {
    const { factory } = getFactory()

    expect(factory.tryGetSchema({ name: "BigNumberInput" })).toEqual({
      type: "string",
    })
    expect(
      factory.tryGetSchema({
        name: "number",
        additionalData: { title: "refund_amount" },
      })
    ).toMatchObject({ type: "number", title: "refund_amount" })
    expect(factory.tryGetSchema({ name: "Product" })).toBe(undefined)
  })

  it("doesn't match the names of object prototype members", () => {
    const { factory } = getFactory()

    expect(factory.tryGetSchema({ name: "toString" })).toBe(undefined)
    expect(factory.tryGetSchema({ name: "constructor" })).toBe(undefined)
  })

  it("only uses query and response schemas in their context", () => {
    const { factory } = getFactory()

    expect(factory.tryGetSchema({ name: "limit" })).toBe(undefined)
    expect(
      factory.tryGetSchema({ name: "limit", context: "query" })
    ).toMatchObject({ type: "number" })
    expect(factory.tryGetSchema({ name: "created_at", context: "query" })).toBe(
      undefined
    )
    expect(
      factory.tryGetSchema({ name: "created_at", context: "response" })
    ).toEqual({ type: "string", format: "date-time" })
  })

  it("keeps the predefined description", () => {
    const { factory } = getFactory()
    const additionalData = { description: "Custom" }

    expect(
      factory.tryGetSchema({ name: "File", additionalData })?.description
    ).toBe("A File to upload.")
    expect(
      factory.tryGetSchema({ name: "BigNumber", additionalData })?.description
    ).toBe("Custom")
  })

  it("returns a new object each time", () => {
    const { factory } = getFactory()

    factory.tryGetSchema({ name: "$and" })!.description = "Changed"
    expect(factory.tryGetSchema({ name: "$and" })?.description).not.toBe(
      "Changed"
    )
  })

  it.each([
    ["strings", "string"],
    ["numbers", "number"],
    ["booleans", "boolean"],
    ["dates", "string"],
  ])("infers the type of the operator map %s", (name, expected) => {
    const { factory, getType } = getFactory()

    expect(
      factory.tryGetSchema({
        name: "OperatorMap",
        context: "query",
        type: getType(name),
      })
    ).toMatchObject({
      properties: {
        $gt: { type: expected },
        $in: { type: "array", items: { type: expected } },
        $exists: { type: "boolean" },
      },
    })
  })

  it("requires the type for operator maps", () => {
    const { factory } = getFactory()

    expect(
      factory.tryGetSchema({ name: "OperatorMap", context: "query" })
    ).toBe(undefined)
  })
})
