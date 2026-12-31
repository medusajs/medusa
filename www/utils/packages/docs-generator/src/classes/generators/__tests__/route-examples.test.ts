import { beforeEach, describe, expect, it, vi } from "vitest"
import { createProject } from "../../../__tests__/project.js"
import RouteExamplesGenerator from "../route-examples.js"

const generate = async (content: string) => {
  const project = createProject({
    "packages/core/js-sdk/src/admin/product.ts": content,
    "packages/core/js-sdk/src/client.ts":
      "/** @example\n * a */\nexport const a = () => fetch(`/admin/ignored`)",
  })
  await new RouteExamplesGenerator({
    paths: [project.resolve("packages/core/js-sdk/src")],
  }).run()

  return JSON.parse(
    project.read(
      "www/utils/generated/route-examples-output/route-examples.json"
    )
  )
}

const method = (body: string, example = "sdk.example()", modifier = "") => `
export class Product {
  /**
   * @example
   * ${example}
   */
  ${modifier} async run(id: string, optionId: string) { ${body} }
}`

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("RouteExamplesGenerator", () => {
  it.each([
    [
      'return this.client.fetch(`/admin/products/${id}`, { method: "POST" })',
      "POST /admin/products/{id}",
    ],
    ["return this.client.fetch(`/admin/products`)", "GET /admin/products"],
    [
      'return this.client.fetch(`/admin/products?${id}`, { method: "DELETE" })',
      "DELETE /admin/products",
    ],
    [
      "return this.client.fetch(`/admin/products/${encodeURIComponent(String(id))}`)",
      "GET /admin/products/{id}",
    ],
  ])("finds the route of %s", async (body, route) => {
    expect(await generate(method(body))).toEqual({
      [route]: { "js-sdk": "sdk.example()" },
    })
  })

  it("replaces local variables in the route", async () => {
    expect(
      await generate(
        `const base = "/admin/products"\n${method(
          "return this.client.fetch(`${base}/${id}`)"
        )}`
      )
    ).toHaveProperty(["GET /admin/products/{id}"])
  })

  it("extracts the example from a code block", async () => {
    expect(
      await generate(
        method(
          "return this.client.fetch(`/admin/products`)",
          "To list products:\n   *\n   * ```ts\n   * sdk.list()\n   * ```"
        )
      )
    ).toEqual({ "GET /admin/products": { "js-sdk": "sdk.list()" } })
  })

  it("ignores private methods and those without a route", async () => {
    expect(
      await generate(
        method("return this.client.fetch(`/admin/a`)", "a", "private")
      )
    ).toEqual({})
    expect(await generate(method("return id"))).toEqual({})
  })
})
