import ts from "typescript"
import { describe, expect, it } from "vitest"
import {
  createProject,
  findNamed,
  parseSource,
} from "../../../__tests__/project.js"
import { OpenApiSchema } from "../../../types/index.js"
import OasKindGenerator from "../oas.js"

const TYPES = `
interface MedusaRequest<T = unknown> { body: T }
interface AuthenticatedMedusaRequest<T = unknown> { body: T }
interface MedusaResponse<T = unknown> { body: T }
`

const createGenerator = (content = "", fileName?: string) => {
  createProject()
  const { sourceFile, ...options } = parseSource(content, fileName)

  return { sourceFile, generator: new OasKindGenerator(options), ...options }
}

const getFunction = (content: string, fileName?: string) => {
  const { generator, sourceFile } = createGenerator(content, fileName)

  return {
    generator,
    node: findNamed(sourceFile, "GET") as ts.FunctionDeclaration,
  }
}

describe("isAllowed", () => {
  const isAllowed = (content: string) => {
    const { generator, sourceFile } = createGenerator(`${TYPES}${content}`)

    return generator.isAllowed(sourceFile.statements.at(-1)!)
  }

  it.each([
    "export async function GET(req: MedusaRequest, res: MedusaResponse) {}",
    "export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {}",
    "export const GET = (req: MedusaRequest | AuthenticatedMedusaRequest, res: MedusaResponse) => {}",
    "export const GET = (req: MedusaRequest & { a: string }, res: MedusaResponse) => {}",
  ])("allows %s", (content) => {
    expect(isAllowed(content)).toBe(true)
  })

  it.each([
    "export function get(req: MedusaRequest, res: MedusaResponse) {}",
    "export function GET(req: MedusaRequest) {}",
    "export function GET(req: Request, res: MedusaResponse) {}",
    "export function GET(req: MedusaRequest, res: Response) {}",
    "/** @ignore */\nexport function GET(req: MedusaRequest, res: MedusaResponse) {}",
    "export const GET = 1",
  ])("doesn't allow %s", (content) => {
    expect(isAllowed(content)).toBe(false)
  })
})

describe("typeToSchema", () => {
  const toSchema = (
    type: string,
    context?: "request" | "response" | "query"
  ) => {
    const { sourceFile, checker, generator } = createGenerator(`
      enum Status { ACTIVE = "active", DRAFT = "draft" }
      interface Item { id: string; quantity?: number }
      type DeleteResponse<T extends string> = { id: string; object: T; deleted: boolean }
      interface ItemDeleteResponse extends DeleteResponse<"item"> {}
      interface Category { name: string; parent: Category; children: Category[] }
      interface Root { field: ${type} }
    `)

    return generator.typeToSchema({
      itemType: checker.getTypeAtLocation(findNamed(sourceFile, "field")),
      title: "field",
      context,
      saveSchema: false,
    })
  }

  it.each<[string, Partial<OpenApiSchema>]>([
    ["string", { type: "string" }],
    ["number", { type: "number" }],
    ["boolean", { type: "boolean" }],
    ["true", { type: "boolean" }],
    ["Date", { type: "string", format: "date-time" }],
    ["number | null", { type: "number" }],
    ["Status", { type: "string", enum: ["active", "draft"] }],
    ["Status.ACTIVE", { type: "string", enum: ["active"] }],
    [`"a" | "b"`, { type: "string", enum: ["a", "b"] }],
    ["1 | 2", { type: "number", enum: [1, 2] }],
    ["string[]", { type: "array", items: { type: "string" } as OpenApiSchema }],
  ])("converts %s", (type, expected) => {
    expect(toSchema(type)).toMatchObject(expected)
  })

  it("converts unions and intersections", () => {
    expect(toSchema(`"a" | "b" | number`)).toMatchObject({
      oneOf: [{ type: "string", enum: ["a", "b"] }, { type: "number" }],
    })
    expect(toSchema("Item & { note: string }")).toMatchObject({
      allOf: [
        { "x-schemaName": "Item" },
        { properties: { note: { type: "string" } } },
      ],
    })
  })

  it("converts interfaces", () => {
    expect(toSchema("Item")).toMatchObject({
      type: "object",
      "x-schemaName": "Item",
      required: ["id"],
      properties: { id: { type: "string" }, quantity: { type: "number" } },
    })
  })

  it.each([
    [`Pick<Item, "id">`, ["id"]],
    [`Omit<Item, "id">`, ["quantity"]],
    ["Partial<Item>", ["id", "quantity"]],
  ])("converts the properties of %s", (type, expected) => {
    expect(Object.keys(toSchema(type).properties!)).toEqual(expected)
  })

  it("doesn't name subsets or require partial properties", () => {
    expect(toSchema(`Pick<Item, "id">`)["x-schemaName"]).toBe(undefined)
    expect(toSchema("Partial<Item>").required).toBe(undefined)
  })

  it("sets the required properties of a record's values", () => {
    const schema = toSchema("Record<string, Item>")

    expect(schema.required).toBe(undefined)
    expect(schema.properties).toBe(undefined)
    expect(schema.additionalProperties).toMatchObject({
      required: ["id"],
      properties: { id: { type: "string" }, quantity: { type: "number" } },
    })
  })

  it("references the parent in recursive types", () => {
    const $ref = "#/components/schemas/Category"

    expect(toSchema("Category").properties).toMatchObject({
      name: { type: "string" },
      parent: { $ref },
      children: { type: "array", items: { $ref } },
    })
  })

  it("sets the default object name of delete responses", () => {
    expect(toSchema("ItemDeleteResponse").properties?.object).toMatchObject({
      default: "item",
    })
  })

  it("uses the predefined schemas of the context", () => {
    expect(toSchema("{ limit: number }", "query").properties).toMatchObject({
      limit: { externalDocs: { url: "#pagination" } },
    })
  })

  it("uses the tags of properties", () => {
    expect(
      toSchema(`{
        /** @ignore */
        hidden: string
        /**
         * The old name.
         * @deprecated Use another.
         */
        old: string
        /** @featureFlag flag */
        flagged: string
      }`).properties
    ).toEqual({
      old: expect.objectContaining({
        description: "The old name.",
        deprecated: true,
      }),
      flagged: expect.objectContaining({ "x-featureFlag": "flag" }),
    })
  })
})

describe("path helpers", () => {
  it("retrieves the path of a route's file", () => {
    const { generator, node } = getFunction(
      "export function GET() {}",
      "/packages/medusa/src/api/admin/products/[id]/variants/[variant_id]/route.ts"
    )

    expect(generator.getOasPath(node)).toEqual({
      oasPath: "admin/products/[id]/variants/[variant_id]",
      normalized: "/admin/products/{id}/variants/{variant_id}",
    })
    expect(generator.getAssociatedFileName(node)).toMatch(
      /operations\/admin\/get_admin_products_\[id\]_variants_\[variant_id\]\.ts$/
    )
  })

  it("retrieves the operation ID and tag", () => {
    const { generator } = createGenerator()
    const splitOasPath = "admin/price-lists/[id]/prices/[price_id]".split("/")

    expect(generator.getOperationId({ methodName: "post", splitOasPath })).toBe(
      "PostPriceListsIdPricesPrice_id"
    )
    expect(generator.getTagName(splitOasPath)).toBe("Price Lists")
    expect(generator.getTagName(["admin"])).toBe(undefined)
  })

  it("retrieves the path parameters", () => {
    const { generator } = createGenerator()

    expect(
      generator
        .getPathParameters({
          oasPath: "admin/products/[id]/variants/[variant_id]",
          tagName: "Products",
        })
        .map(({ name, required }) => [name, required])
    ).toEqual([
      ["id", true],
      ["variant_id", true],
    ])
  })
})

describe("authentication", () => {
  const getDetails = (oasPath: string, method = "get", content = "") => {
    const { generator, node } = getFunction(
      `${content}\nexport function GET() {}`
    )
    const details = generator.getAuthenticationDetails(node, oasPath, method)

    return {
      isAuthenticated: details.isAuthenticated,
      security: generator
        .getSecurity({
          ...details,
          auth_types: details.allowedAuthTypes,
        })
        ?.flatMap((item) => Object.keys(item)),
    }
  }

  it.each([
    ["admin/products", ["api_token", "cookie_auth", "jwt_token"]],
    ["admin/users/me", ["cookie_auth", "jwt_token"]],
    ["store/customers/me", ["cookie_auth", "jwt_token"]],
    ["store/products", undefined],
    ["store/orders/[id]", undefined],
  ])("retrieves the security of %s", (oasPath, security) => {
    expect(getDetails(oasPath)).toEqual({
      isAuthenticated: security !== undefined,
      security,
    })
  })

  it("supports disabling authentication in the route's file", () => {
    const content = "export const AUTHENTICATE = false"

    expect(getDetails("admin/products", "get", content).isAuthenticated).toBe(
      false
    )
    expect(
      getDetails("admin/invites/accept", "post", content).isAuthenticated
    ).toBe(true)
  })
})

describe("getResponseDetails", () => {
  it.each([
    ["res.json({})", "200", undefined],
    ["res.status(201).json({})", "201", undefined],
    ["res.sendStatus(200)", "200", "OK"],
    ["res.sendStatus(201)", "201", "Created"],
  ])("retrieves the details of %s", (statement, status, message) => {
    const { generator, node } = getFunction(
      `export function GET(req, res) { ${statement} }`
    )
    const details = generator.getResponseDetails(node)

    expect(details.status).toBe(status)
    expect(details.content?.["text/plain"].schema).toEqual(
      message ? expect.objectContaining({ example: message }) : undefined
    )
  })
})

describe("getAssociatedWorkflow", () => {
  const getWorkflow = (imports: string, body: string) => {
    const { generator, node } = getFunction(
      `${imports}\nexport async function GET(req) { ${body} }`
    )

    return generator.getAssociatedWorkflow(node)
  }
  const coreFlows = `import { aWorkflow, bWorkflow, cWorkflowId } from "@medusajs/core-flows"`

  it("retrieves the used workflow", () => {
    expect(getWorkflow(coreFlows, "await bWorkflow(req.scope).run()")).toBe(
      "bWorkflow"
    )
    expect(getWorkflow(coreFlows, "await we.run(cWorkflowId, {})")).toBe(
      "cWorkflow"
    )
  })

  it("ignores unused workflows and other packages", () => {
    expect(getWorkflow(coreFlows, "")).toBe(undefined)
    expect(
      getWorkflow(`import { aWorkflow } from "./a"`, "aWorkflow(req).run()")
    ).toBe(undefined)
  })
})

describe("updateParameters", () => {
  const param = (name: string, extra = {}) => ({
    name,
    in: "query",
    required: false,
    schema: { type: "string" as const },
    ...extra,
  })

  it("adds, removes, and updates parameters of the specified types", () => {
    const result = createGenerator().generator.updateParameters({
      oldParameters: [
        param("id", { in: "path" }),
        param("removed"),
        param("kept", { description: "Custom" }),
        param("changed"),
      ],
      newParameters: [
        param("kept", { description: "Generated" }),
        param("changed", { required: true, schema: { type: "number" } }),
        param("added"),
      ],
      types: ["query"],
    })

    expect(result.wasUpdated).toBe(true)
    expect(result.parameters).toEqual([
      param("id", { in: "path" }),
      param("kept", { description: "Custom" }),
      param("changed", { required: true, schema: { type: "number" } }),
      param("added"),
    ])
  })

  it("detects that nothing changed", () => {
    expect(
      createGenerator().generator.updateParameters({
        oldParameters: [param("a")],
        newParameters: [param("a")],
        types: ["query"],
      })
    ).toEqual({ parameters: [param("a")], wasUpdated: false })
  })
})

describe("updateSchema", () => {
  const object = (properties: OpenApiSchema["properties"]): OpenApiSchema => ({
    type: "object",
    properties,
  })

  it("keeps custom descriptions and replaces the placeholder", () => {
    const result = createGenerator().generator.updateSchema({
      oldSchema: object({
        a: { type: "string", description: "Custom" },
        b: { type: "string", description: "SUMMARY" },
      }),
      newSchema: object({
        a: { type: "string", description: "Generated" },
        b: { type: "string", description: "Generated" },
      }),
    })

    expect(result).toMatchObject({
      wasUpdated: false,
      schema: {
        properties: {
          a: { description: "Custom" },
          b: { description: "Generated" },
        },
      },
    })
  })

  it("adds and removes properties", () => {
    const result = createGenerator().generator.updateSchema({
      oldSchema: object({ a: { type: "string" }, b: { type: "string" } }),
      newSchema: {
        ...object({ b: { type: "string" }, c: { type: "string" } }),
        required: ["c"],
      },
    })

    expect(Object.keys(result!.schema!.properties!)).toEqual(["b", "c"])
    expect(result!.schema!.required).toEqual(["c"])
  })

  it("replaces the schema if its type changes", () => {
    expect(
      createGenerator().generator.updateSchema({
        oldSchema: { type: "string", description: "Custom" },
        newSchema: { type: "array", items: { type: "string" } },
      })
    ).toMatchObject({
      wasUpdated: true,
      schema: { type: "array", description: "Custom" },
    })
  })

  it("removes the schema if there's no new one", () => {
    expect(
      createGenerator().generator.updateSchema({
        oldSchema: { type: "string" },
      })
    ).toEqual({ schema: undefined, wasUpdated: true })
  })

  it("adds and removes the deprecation and feature flag", () => {
    const flags = { deprecated: true, "x-featureFlag": "flag" }

    expect(
      createGenerator().generator.updateSchema({
        oldSchema: { type: "string" },
        newSchema: { type: "string", ...flags },
      })?.schema
    ).toMatchObject(flags)
    expect(
      Object.keys(
        createGenerator().generator.updateSchema({
          oldSchema: { type: "string", ...flags },
          newSchema: { type: "string" },
        })!.schema!
      )
    ).not.toContain("deprecated")
  })
})
