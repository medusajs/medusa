import { describe, expect, test } from "vitest"
import type { OpenAPI } from "types"
import generateSchemaExamples from "../generate-schema-examples"

const schema = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", example: "cart_123" },
    email: { type: "string", example: "test@example.com" },
  },
} as unknown as OpenAPI.SchemaObject

describe("generateSchemaExamples", () => {
  test("returns no examples without a schema", () => {
    expect(generateSchemaExamples({ schemaExample: { id: "1" } })).toEqual([])
  })

  test("prefers the schema's examples and skips references", () => {
    expect(
      generateSchemaExamples({
        schema,
        schemaExamples: {
          first: { summary: "First", value: { id: "1" } },
          second: { value: { id: "2" } },
          reference: { $ref: "./example.yaml" },
        } as OpenAPI.OpenAPIV3.ExampleObject,
        schemaExample: { id: "3" },
      })
    ).toEqual([
      { title: "First", value: "first", content: '{"id": "1"}' },
      { title: "", value: "second", content: '{"id": "2"}' },
    ])
  })

  test("uses the schema's single example", () => {
    expect(
      generateSchemaExamples({ schema, schemaExample: { id: "3" } })
    ).toEqual([{ title: "", value: "", content: '{"id": "3"}' }])
  })

  test("generates an example with only required properties by default", () => {
    const [example] = generateSchemaExamples({ schema })
    expect(JSON.parse(example.content)).toEqual({ id: "cart_123" })
  })

  test("generates an example with all properties", () => {
    const [example] = generateSchemaExamples({
      schema,
      options: { skipNonRequired: false },
    })
    expect(JSON.parse(example.content)).toEqual({
      id: "cart_123",
      email: "test@example.com",
    })
  })
})
