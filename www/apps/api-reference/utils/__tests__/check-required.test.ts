import { describe, expect, test } from "vitest"
import type { OpenAPI } from "types"
import checkRequired from "../check-required"

const schema = { type: "object", required: ["id"] } as OpenAPI.SchemaObject

describe("checkRequired", () => {
  test("checks whether the property is required", () => {
    expect(checkRequired(schema, "id")).toBe(true)
    expect(checkRequired(schema, "title")).toBe(false)
  })

  test("is falsy without a property or required fields", () => {
    expect(checkRequired(schema)).toBeFalsy()
    expect(
      checkRequired({ type: "object" } as OpenAPI.SchemaObject, "id")
    ).toBeFalsy()
  })
})
