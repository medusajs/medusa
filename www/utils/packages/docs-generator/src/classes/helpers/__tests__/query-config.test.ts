import { describe, expect, it, vi } from "vitest"
import { createProject } from "../../../__tests__/project.js"
import QueryConfigHelper from "../query-config.js"

const API_PATH = "packages/medusa/src/api"

const getRestrictions = (
  middlewares: string,
  oasPath: string,
  httpMethod = "get"
) => {
  const { resolve } = createProject({
    [`${API_PATH}/store/products/query-config.ts`]: `
      const defaults = ["id", "title"]
      export const listConfig = { defaults, allowed: [...defaults, "id", /_link$/], isList: true }
      export const retrieveConfig = { defaults, disallowed: ["secret"] }
      export const openConfig = { defaults }
    `,
    [`${API_PATH}/store/products/middlewares.ts`]: `
      import * as QueryConfig from "./query-config"
      import { retrieveConfig, openConfig } from "./query-config"
      import { missingConfig } from "./missing"
      const localConfig = { allowed: ["local"] }
      export const routes = [${middlewares}]
    `,
  })

  return new QueryConfigHelper().getFieldRestrictions({
    routeFilePath: resolve(`${API_PATH}/${oasPath}/route.ts`),
    oasPath,
    httpMethod,
  })
}

const route = (matcher: string, config: string, method = `["GET"]`) =>
  `{ method: ${method}, matcher: "${matcher}", middlewares: [other(), validateAndTransformQuery(Schema, ${config})] }`

describe("getFieldRestrictions", () => {
  it("retrieves the fields of a namespace import without duplicates", () => {
    expect(
      getRestrictions(
        route("/store/products", "QueryConfig.listConfig"),
        "store/products"
      )
    ).toEqual({ allowed: ["id", "title", "/_link$/"] })
  })

  it("matches path parameters regardless of their name", () => {
    expect(
      getRestrictions(
        route("/store/products/:product_id", "retrieveConfig"),
        "store/products/[id]"
      )
    ).toEqual({ disallowed: ["secret"] })
  })

  it("prefers exact matchers over wildcards", () => {
    expect(
      getRestrictions(
        [
          route("/store/products*", "retrieveConfig"),
          route("/store/products", "QueryConfig.listConfig", `"ALL"`),
        ].join(),
        "store/products"
      )
    ).toHaveProperty("allowed")
  })

  it("only matches the route's method and path", () => {
    const middlewares = route("/store/products", "retrieveConfig")

    expect(getRestrictions(middlewares, "store/products", "post")).toBe(
      undefined
    )
    expect(getRestrictions(middlewares, "store/products/[id]")).toBe(undefined)
  })

  it("returns undefined for configurations without restrictions", () => {
    expect(
      getRestrictions(route("/store/products", "openConfig"), "store/products")
    ).toBe(undefined)
  })

  it("warns if the configuration can't be loaded", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})

    expect(
      getRestrictions(
        route("/store/products", "missingConfig"),
        "store/products"
      )
    ).toBe(undefined)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("missingConfig"))
  })

  it("returns undefined for files outside an api directory", () => {
    expect(
      new QueryConfigHelper().getFieldRestrictions({
        routeFilePath: "/src/route.ts",
        oasPath: "store/products",
        httpMethod: "get",
      })
    ).toBe(undefined)
  })
})
