import { describe, expect, it } from "vitest"
import { parseEventPayload } from "../event-parser"

const payload = `{
  id, // The ID of the order
  is_draft, // (boolean) Whether it's a draft
  total, // (number) The total
  items, // (array) The items
  metadata // (object) Custom data
}`

describe("parseEventPayload", () => {
  it("creates an example value for each type", () => {
    expect(parseEventPayload(payload).payload_for_snippet).toEqual({
      id: "test",
      is_draft: true,
      total: 1,
      items: [{}],
      metadata: {},
    })
  })

  it("creates a schema of the payload", () => {
    const { parsed_payload } = parseEventPayload(payload)
    expect(parsed_payload.properties.payload).toMatchObject({
      type: "object",
      required: ["id", "is_draft", "total", "items", "metadata"],
      properties: {
        id: { type: "string", description: "The ID of the order" },
        is_draft: { type: "boolean", description: "Whether it's a draft" },
      },
    })
  })

  it("supports an empty payload", () => {
    expect(parseEventPayload("{}").payload_for_snippet).toEqual({})
  })
})
