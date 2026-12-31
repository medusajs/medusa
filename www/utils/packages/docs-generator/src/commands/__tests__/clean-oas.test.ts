import { beforeEach, describe, expect, it, vi } from "vitest"
import { parse, stringify } from "yaml"
import { createApiProject, OAS_PATH } from "../../__tests__/api-project.js"
import formatOas from "../../utils/format-oas.js"
import cleanOas from "../clean-oas.js"

const operation = (
  method: string,
  path: string,
  { tag, schema, ...extra }: Record<string, unknown> = {}
) =>
  `/**\n ${formatOas(
    {
      tags: tag ? [tag as string] : undefined,
      responses: schema
        ? {
            "200": {
              description: "OK",
              content: {
                "application/json": {
                  schema: { $ref: `#/components/schemas/${schema}` },
                },
              },
            },
          }
        : undefined,
      operationId: "Test",
      ...extra,
    },
    `@oas [${method}] ${path}`
  )}*/\n`

const schema = (name: string, reference?: string) =>
  `/**\n ${formatOas(
    {
      type: "object",
      "x-schemaName": name,
      properties: reference
        ? { a: { $ref: `#/components/schemas/${reference}` } }
        : {},
    },
    `@schema ${name}`
  )}*/\n`

const OPERATIONS = `${OAS_PATH}/operations`
const SCHEMAS = `${OAS_PATH}/schemas`

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("cleanOas", () => {
  it("only keeps operations of existing routes", async () => {
    const files = {
      [`${OPERATIONS}/admin/get_admin_products.ts`]: operation(
        "get",
        "/admin/products"
      ),
      [`${OPERATIONS}/admin/get_admin_ignored.ts`]: operation(
        "get",
        "/admin/ignored",
        { "x-ignoreCleanup": true }
      ),
      [`${OPERATIONS}/store/post_auth.ts`]: operation(
        "post",
        "/auth/customer/emailpass"
      ),
    }
    const removedFiles = {
      [`${OPERATIONS}/admin/delete_admin_products.ts`]: operation(
        "delete",
        "/admin/products"
      ),
      [`${OPERATIONS}/admin/get_admin_removed.ts`]: operation(
        "get",
        "/admin/removed"
      ),
      [`${OPERATIONS}/admin/invalid.ts`]: "invalid",
    }
    const project = createApiProject({
      ...files,
      ...removedFiles,
      [`${SCHEMAS}/AuthResponse.ts`]: schema("AuthResponse"),
    })
    await cleanOas()

    expect(Object.keys(files).filter(project.exists)).toEqual(
      Object.keys(files)
    )
    expect(Object.keys(removedFiles).filter(project.exists)).toEqual([])
  })

  it("removes the tags and schemas that are only used by removed routes", async () => {
    const project = createApiProject({
      [`${OPERATIONS}/admin/get_admin_products.ts`]: operation(
        "get",
        "/admin/products",
        { tag: "Products", schema: "Product" }
      ),
      [`${OPERATIONS}/admin/get_admin_removed.ts`]: operation(
        "get",
        "/admin/removed",
        { tag: "Removed", schema: "Removed" }
      ),
      [`${SCHEMAS}/Product.ts`]: schema("Product", "Variant"),
      [`${SCHEMAS}/Variant.ts`]: schema("Variant"),
      [`${SCHEMAS}/Removed.ts`]: schema("Removed"),
      [`${SCHEMAS}/Invalid.ts`]: "invalid",
      [`${SCHEMAS}/AuthResponse.ts`]: schema("AuthResponse"),
      [`${OAS_PATH}/base/admin.oas.base.yaml`]: stringify({
        tags: [{ name: "Removed" }, { name: "Products" }, { name: "Auth" }],
      }),
    })
    await cleanOas()

    expect(
      ["Product", "Variant", "Removed", "Invalid", "AuthResponse"].filter(
        (name) => project.exists(`${SCHEMAS}/${name}.ts`)
      )
    ).toEqual(["Product", "Variant", "AuthResponse"])
    expect(
      parse(project.read(`${OAS_PATH}/base/admin.oas.base.yaml`)).tags
    ).toEqual([{ name: "Auth" }, { name: "Products" }])
  })
})
