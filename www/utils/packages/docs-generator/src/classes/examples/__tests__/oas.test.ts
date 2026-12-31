import { describe, expect, it } from "vitest"
import { createProject } from "../../../__tests__/project.js"
import OasExamplesGenerator from "../oas.js"

const createGenerator = (routeExamples = {}) => {
  createProject({
    "www/utils/generated/route-examples-output/route-examples.json":
      JSON.stringify(routeExamples),
  })

  return new OasExamplesGenerator()
}

describe("generateJsSdkExanmple", () => {
  it("matches the route regardless of its parameters' names", () => {
    const example = createGenerator({
      "GET /store/products/{productId}": { "js-sdk": "sdk.retrieve()" },
    }).generateJsSdkExanmple({ method: "get", path: "/store/products/{id}" })

    expect(example).toMatch(/sdk\.retrieve\(\)$/)
    expect(example).toContain("publishableKey")
  })

  it("returns an empty string for other routes", () => {
    expect(
      createGenerator({
        "GET /admin/products": { "js-sdk": "sdk.list()" },
      }).generateJsSdkExanmple({ method: "post", path: "/admin/products" })
    ).toBe("")
  })
})

describe("generateCurlExample", () => {
  it("generates an example of an admin route", () => {
    expect(
      createGenerator().generateCurlExample({
        method: "get",
        path: "/admin/products",
        isAdminAuthenticated: true,
      })
    ).toBe(
      "curl '{backend_url}/admin/products' \\\n-H 'Authorization: Bearer {access_token}'"
    )
  })

  it("adds the publishable API key and body to a store route", () => {
    const example = createGenerator().generateCurlExample({
      method: "post",
      path: "/store/carts",
      requestSchema: {
        type: "object",
        required: ["quantity"],
        properties: { quantity: { type: "number" }, note: { type: "string" } },
      },
    })

    expect(example).toMatch(/^curl -X POST/)
    expect(example).not.toContain("Authorization")
    expect(example).toContain("x-publishable-api-key")
    expect(example).toContain("Content-Type: application/json")
    expect(example).toContain(`"quantity"`)
    expect(example).not.toContain(`"note"`)
  })
})

describe("getSchemaRequiredData", () => {
  it("retrieves the required data of nested objects and arrays", () => {
    const data = createGenerator().getSchemaRequiredData({
      type: "object",
      required: ["address", "items", "tags", "reference"],
      properties: {
        address: {
          type: "object",
          properties: { city: { type: "string" } },
        },
        items: {
          type: "array",
          items: {
            type: "object",
            required: ["id"],
            properties: { id: { type: "string" }, note: { type: "string" } },
          },
        },
        tags: { type: "array", items: { type: "string" } },
        reference: { $ref: "#/components/schemas/A" },
      },
    })

    expect(data).toEqual({
      address: { city: expect.any(String) },
      items: [{ id: expect.any(String) }],
      tags: [expect.any(String)],
    })
  })
})
