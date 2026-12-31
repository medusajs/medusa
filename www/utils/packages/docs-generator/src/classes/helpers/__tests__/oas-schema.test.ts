import { beforeEach, describe, expect, it, vi } from "vitest"
import { createProject, Project } from "../../../__tests__/project.js"
import { OpenApiSchema } from "../../../types/index.js"
import OasSchemaHelper from "../oas-schema.js"

const SCHEMAS_PATH = "www/utils/generated/oas-output/schemas"
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const product = (): OpenApiSchema => ({
  type: "object",
  "x-schemaName": "ProductDTO",
  properties: { id: { type: "string" } },
})

let project: Project
let helper: OasSchemaHelper

beforeEach(() => {
  project = createProject()
  helper = new OasSchemaHelper()
})

describe("normalizeSchemaName", () => {
  it.each([
    ["ProductDTO", "Product"],
    ["#/components/schemas/Product", "Product"],
    ["OrderType", "Order"],
    ["AdminProductType", "AdminProductType"],
  ])("normalizes %s to %s", (name, expected) => {
    expect(helper.normalizeSchemaName(name)).toBe(expected)
  })
})

describe("namedSchemaToReference", () => {
  it("returns undefined for schemas without a name", () => {
    expect(helper.namedSchemaToReference({ type: "object" })).toBe(undefined)
  })

  it("converts nested schemas to references", () => {
    const reference = helper.namedSchemaToReference({
      type: "object",
      "x-schemaName": "Order",
      properties: {
        product: product(),
        products: { type: "array", items: product() },
        either: { oneOf: [{ type: "string" }, product()] },
      },
    } as OpenApiSchema)

    expect(reference).toEqual(ref("Order"))
    expect(helper.getSchemaByName("Order")?.schema.properties).toEqual({
      product: ref("Product"),
      products: { type: "array", items: ref("Product") },
      either: { oneOf: [{ type: "string" }, ref("Product")] },
    })
    expect(helper.getSchemaByName("Product")?.schema.properties).toEqual({
      id: { type: "string" },
    })
  })

  it("replaces a stored schema only if it's empty", () => {
    helper.namedSchemaToReference({
      type: "object",
      "x-schemaName": "Product",
    })
    helper.namedSchemaToReference(product())
    helper.namedSchemaToReference({
      ...product(),
      properties: { title: { type: "string" } },
    } as OpenApiSchema)

    expect(helper.getSchemaByName("Product")?.schema.properties).toEqual({
      id: { type: "string" },
    })
  })
})

describe("schemaChildrenToRefs", () => {
  it.each(["allOf", "oneOf"] as const)("converts %s items", (key) => {
    expect(
      helper.schemaChildrenToRefs({ [key]: [product(), ref("Order")] })
    ).toEqual({ [key]: [ref("Product"), ref("Order")] })
  })

  it("converts array items and properties", () => {
    expect(
      helper.schemaChildrenToRefs({
        type: "object",
        properties: { products: { type: "array", items: product() } },
      })
    ).toEqual({
      type: "object",
      properties: { products: { type: "array", items: ref("Product") } },
    })
  })

  it("converts the properties of additional properties", () => {
    expect(
      helper.schemaChildrenToRefs({
        type: "object",
        additionalProperties: {
          type: "object",
          properties: { product: product() },
        },
      })
    ).toEqual({
      type: "object",
      additionalProperties: {
        type: "object",
        properties: { product: ref("Product") },
      },
    })
  })
})

describe("isSchemaEmpty", () => {
  it.each<[OpenApiSchema | undefined, boolean]>([
    [undefined, true],
    [{}, true],
    [{ type: "object" }, true],
    [{ type: "object", additionalProperties: true }, true],
    [{ type: "object", additionalProperties: ref("Product") }, false],
    [{ type: "object", properties: { id: {} } }, false],
    [{ type: "array", items: {} }, true],
    [{ type: "array", items: ref("Product") }, false],
    [{ type: "string" }, false],
  ])("checks %j", (schema, expected) => {
    expect(helper.isSchemaEmpty(schema)).toBe(expected)
  })
})

describe("parseSchema", () => {
  it("parses a schema comment", () => {
    expect(
      helper.parseSchema("/**\n * @schema Product\n * type: object\n */")
    ).toEqual({ schema: { type: "object" }, schemaPrefix: "@schema Product" })
  })

  it("returns undefined for other comments", () => {
    expect(helper.parseSchema("/**\n * @oas [get] /a\n */")).toBe(undefined)
  })

  it("throws for invalid YAML only if it's specified", () => {
    const content = "/**\n * @schema Product\n * a: b: c\n */"
    vi.spyOn(console, "error").mockImplementation(() => {})

    expect(helper.parseSchema(content)).toBe(undefined)
    expect(() => helper.parseSchema(content, true)).toThrow()
  })
})

describe("writeNewSchemas", () => {
  it("writes schemas that can be read again", () => {
    helper.namedSchemaToReference(product())
    helper.writeNewSchemas()
    helper.init()

    expect(helper.getSchemaByName("ProductDTO")).toEqual({
      schema: { ...product(), "x-schemaName": "Product" },
      schemaPrefix: "@schema Product",
    })
  })

  it("doesn't overwrite a schema with an empty one", () => {
    helper.namedSchemaToReference(product())
    helper.writeNewSchemas()
    helper.init()
    const content = project.read(`${SCHEMAS_PATH}/Product.ts`)

    helper.namedSchemaToReference({
      type: "object",
      "x-schemaName": "Product",
    })
    helper.writeNewSchemas()

    expect(project.read(`${SCHEMAS_PATH}/Product.ts`)).toBe(content)
  })
})

describe("getSchemaByName", () => {
  it("reads the written schema when updating", () => {
    helper.namedSchemaToReference(product())
    project.write(
      `${SCHEMAS_PATH}/Product.ts`,
      "/**\n * @schema Product\n * type: object\n * description: Written\n */"
    )

    expect(helper.getSchemaByName("Product")?.schema.description).toBe(
      undefined
    )
    expect(
      helper.getSchemaByName("Product", true, true)?.schema.description
    ).toBe("Written")
  })

  it("returns undefined if the schema doesn't exist", () => {
    expect(helper.getSchemaByName("Missing")).toBe(undefined)
  })
})

describe("tagNameToSchemaName", () => {
  it.each([
    ["Product Categories", "admin", "AdminProductCategory"],
    ["Carts", "store", "StoreCart"],
    ["Views", "admin", "AdminViewConfiguration"],
  ] as const)("converts %s in %s", (tag, area, expected) => {
    expect(helper.tagNameToSchemaName(tag, area)).toBe(expected)
  })
})
