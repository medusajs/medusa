import { beforeEach, describe, expect, it, vi } from "vitest"
import { parse } from "yaml"
import {
  API_PATH,
  createApiProject,
  OAS_PATH,
  PRODUCT_ROUTE,
} from "../../../__tests__/api-project.js"
import { Project } from "../../../__tests__/project.js"
import parseOas from "../../../utils/parse-oas.js"
import OasSchemaHelper from "../../helpers/oas-schema.js"
import OasGenerator from "../oas.js"

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const ROUTE_PATH = `${API_PATH}/admin/products/route.ts`

const generate = async (project: Project, dryRun = false) => {
  const generator = new OasGenerator({
    paths: [project.resolve(API_PATH)],
    dryRun,
  })
  await generator.run()
}

const readOperation = (project: Project, name: string) =>
  parseOas(project.read(`${OAS_PATH}/operations/${name}.ts`))!

const readSchema = (project: Project, name: string) =>
  new OasSchemaHelper().parseSchema(
    project.read(`${OAS_PATH}/schemas/${name}.ts`)
  )?.schema

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("OasGenerator", () => {
  it("generates an operation with query parameters", async () => {
    const project = createApiProject()
    await generate(project)

    const { oas, oasPrefix } = readOperation(
      project,
      "admin/get_admin_products"
    )
    expect(oasPrefix).toBe("@oas [get] /admin/products")
    expect(oas).toMatchObject({
      operationId: "GetProducts",
      summary: "List Products",
      "x-authenticated": true,
      security: [{ api_token: [] }, { cookie_auth: [] }, { jwt_token: [] }],
      tags: ["Products"],
      parameters: [
        { name: "limit", in: "query", required: false },
        { name: "q", in: "query", required: false, schema: { type: "string" } },
      ],
    })
    expect(oas.requestBody).toBe(undefined)
    expect(oas.responses).toMatchObject({
      "200": {
        content: {
          "application/json": {
            schema: {
              required: ["products"],
              properties: {
                products: { type: "array", items: ref("AdminProduct") },
              },
            },
          },
        },
      },
      "400": { $ref: "#/components/responses/400_error" },
    })
  })

  it("generates an operation with a body, workflow, and events", async () => {
    const project = createApiProject({
      "www/utils/generated/events-output.json": JSON.stringify([
        {
          name: "product.created",
          payload: "{ id }",
          workflows: ["createProductsWorkflow"],
        },
        { name: "product.deleted", payload: "", workflows: [] },
      ]),
      "www/utils/generated/route-examples-output/route-examples.json":
        JSON.stringify({
          "POST /admin/products": { "js-sdk": "sdk.admin.product.create()" },
        }),
    })
    await generate(project)

    const { oas } = readOperation(project, "admin/post_admin_products")
    expect(oas).toMatchObject({
      requestBody: {
        content: { "application/json": { schema: ref("AdminCreateProduct") } },
      },
      "x-workflow": "createProductsWorkflow",
      "x-events": [{ name: "product.created", payload: "{ id }" }],
      "x-since": "2.1.0",
    })
    expect(oas["x-events"]).toHaveLength(1)
    expect(Object.keys(oas.responses!)).toContain("201")
    expect(oas["x-codeSamples"]?.map(({ label }) => label)).toEqual([
      "JS SDK",
      "cURL",
    ])
    expect(oas["x-codeSamples"]?.[0].source).toContain(
      "sdk.admin.product.create()"
    )
  })

  it("writes the schemas and tags", async () => {
    const project = createApiProject()
    await generate(project)

    expect(readSchema(project, "AdminProduct")).toMatchObject({
      type: "object",
      required: ["id", "title", "created_at"],
      properties: {
        id: { type: "string", description: "The product's ID." },
        title: { description: "The product's display title." },
        created_at: { type: "string", format: "date-time" },
      },
    })
    expect(
      parse(project.read(`${OAS_PATH}/base/admin.oas.base.yaml`)).tags
    ).toEqual([{ name: "Products", "x-associatedSchema": ref("AdminProduct") }])
  })

  it("generates store routes with their path and header parameters", async () => {
    const project = createApiProject({
      [`${API_PATH}/store/orders/[id]/route.ts`]: `
        import { MedusaRequest, MedusaResponse } from "../../../http"
        export async function GET(req: MedusaRequest, res: MedusaResponse<{ id: string }>) {
          res.json({ id: "" })
        }
      `,
    })
    await generate(project)

    const { oas, oasPrefix } = readOperation(
      project,
      "store/get_store_orders_[id]"
    )
    expect(oasPrefix).toBe("@oas [get] /store/orders/{id}")
    expect(oas["x-authenticated"]).toBe(false)
    expect(oas.security).toBe(undefined)
    expect(oas.parameters).toMatchObject([
      { name: "id", in: "path", required: true },
      { name: "x-publishable-api-key", in: "header", required: true },
      { name: "x-medusa-locale", in: "header", required: false },
      { name: "locale", in: "query", required: false },
    ])
  })

  it("doesn't change the output when it's generated again", async () => {
    const project = createApiProject()
    await generate(project)
    const files = [
      "operations/admin/get_admin_products.ts",
      "schemas/AdminProduct.ts",
      "base/admin.oas.base.yaml",
    ].map((file) => `${OAS_PATH}/${file}`)
    const before = files.map(project.read)

    await generate(project)

    expect(files.map(project.read)).toEqual(before)
  })

  it("keeps manual changes and updates the rest of an operation", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const project = createApiProject()
    await generate(project)

    const operationPath = `${OAS_PATH}/operations/admin/get_admin_products.ts`
    project.write(
      operationPath,
      project
        .read(operationPath)
        .replace("summary: List Products", "summary: Custom Summary")
    )
    const schemaPath = `${OAS_PATH}/schemas/AdminProduct.ts`
    project.write(
      schemaPath,
      project
        .read(schemaPath)
        .replace("The product's display title.", "Custom title.")
    )
    project.write(
      ROUTE_PATH,
      PRODUCT_ROUTE.replace("q?: string", "status: string").replace(
        "created_at: Date",
        "created_at: Date\n  subtitle?: string"
      )
    )
    await generate(project)

    const { oas } = readOperation(project, "admin/get_admin_products")
    expect(oas.summary).toBe("Custom Summary")
    expect(oas.parameters).toMatchObject([
      { name: "limit" },
      { name: "status", required: true },
    ])
    expect(readSchema(project, "AdminProduct")?.properties).toMatchObject({
      title: { description: "Custom title." },
      subtitle: { type: "string" },
    })
  })

  it("updates an operation whose body isn't JSON", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const project = createApiProject({
      [`${OAS_PATH}/operations/admin/post_admin_products.ts`]: `/**
 * @oas [post] /admin/products
 * operationId: PostProducts
 * requestBody:
 *   content:
 *     multipart/form-data:
 *       schema:
 *         type: object
 */`,
    })
    await generate(project)

    expect(
      readOperation(project, "admin/post_admin_products").oas.requestBody
    ).toEqual({
      content: { "application/json": { schema: ref("AdminCreateProduct") } },
    })
  })

  it("adds the field restrictions of the route's middleware", async () => {
    const project = createApiProject({
      [`${API_PATH}/admin/products/query-config.ts`]: `export const listConfig = { allowed: ["id", "title"] }`,
      [`${API_PATH}/admin/products/middlewares.ts`]: `
        import { listConfig } from "./query-config"
        export const routes = [{
          method: ["GET"],
          matcher: "/admin/products",
          middlewares: [validateAndTransformQuery({}, listConfig)],
        }]
      `,
    })
    await generate(project)

    expect(
      readOperation(project, "admin/get_admin_products").oas["x-allowed"]
    ).toEqual(["id", "title"])
    expect(
      readOperation(project, "admin/post_admin_products").oas["x-allowed"]
    ).toBe(undefined)
  })

  it("doesn't write files in a dry run", async () => {
    const project = createApiProject()
    await generate(project, true)

    expect(project.exists(`${OAS_PATH}/operations`)).toBe(false)
  })
})
