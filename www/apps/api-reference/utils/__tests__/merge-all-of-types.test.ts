import { describe, expect, test } from "vitest"
import type { OpenAPI } from "types"
import mergeAllOfTypes from "../merge-all-of-types"

const id = { type: "string" } as OpenAPI.SchemaObject
const count = { type: "number" } as OpenAPI.SchemaObject

describe("mergeAllOfTypes", () => {
  test("returns the schema unchanged without allOf", () => {
    const schema = { type: "string" } as OpenAPI.SchemaObject
    expect(mergeAllOfTypes(schema)).toBe(schema)
  })

  test("merges the properties and required fields of objects", () => {
    expect(
      mergeAllOfTypes({
        allOf: [
          { type: "object", properties: { id }, required: ["id"] },
          { type: "object", properties: { count }, required: ["id", "count"] },
        ],
      } as unknown as OpenAPI.SchemaObject)
    ).toEqual({
      type: "object",
      properties: { id, count },
      required: ["id", "count"],
    })
  })

  test("uses the last definition of a repeated property", () => {
    const { properties } = mergeAllOfTypes({
      allOf: [
        { type: "object", properties: { id } },
        { type: "object", properties: { id: count } },
      ],
    } as unknown as OpenAPI.SchemaObject)
    expect(properties).toEqual({ id: count })
  })

  test("doesn't modify the original schemas", () => {
    const schema = {
      allOf: [
        { type: "object", properties: { id } },
        { type: "object", properties: { count } },
      ],
    } as unknown as OpenAPI.SchemaObject
    mergeAllOfTypes(schema)
    expect(schema.allOf![0].properties).toEqual({ id })
  })

  test("returns the first item when there are no objects", () => {
    expect(
      mergeAllOfTypes({ allOf: [id, count] } as OpenAPI.SchemaObject)
    ).toBe(id)
  })
})
