import ts from "typescript"
import { describe, expect, it } from "vitest"
import {
  getResolvedResources,
  getResolvedResourcesByStepId,
  getResolvedResourcesOfStep,
} from "../get-resolved-resources.js"

function parse<T extends ts.Expression>(code: string): T {
  const sourceFile = ts.createSourceFile(
    "index.ts",
    `const value = ${code}`,
    ts.ScriptTarget.Latest,
    true
  )
  const statement = sourceFile.statements[0] as ts.VariableStatement

  return statement.declarationList.declarations[0].initializer as T
}

describe("getResolvedResources", () => {
  it("finds the resources resolved in a function", () => {
    expect(
      getResolvedResources(
        parse(`async (input, { container }) => {
  const service = container.resolve<IApiKeyService>(Modules.API_KEY)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY), other = 1
  const custom = container.resolve("customService")
  const dynamic = container.resolve(key)
  const unrelated = other.resolve(Modules.ORDER)
  await service.run()
}`)
      )
    ).toEqual(["api key", "query", "custom service"])
  })

  it("supports functions that return another function", () => {
    expect(
      getResolvedResources(
        parse(`() => async ({ container }) => {
  const service = container.resolve(Modules.ORDER)
}`)
      )
    ).toEqual(["order"])
  })

  it("returns nothing for functions without a block", () => {
    expect(getResolvedResources(parse("() => 1"))).toEqual([])
  })
})

describe("getResolvedResourcesOfStep", () => {
  const getBody = (name: string) => `{
  const service = container.resolve(Modules.${name})
}`

  it.each([
    [
      "arrow functions",
      `createStep("step", async () => ${getBody("ORDER")}, async () => ${getBody(
        "CART"
      )})`,
    ],
    [
      "function expressions",
      `createStep("step", async function () ${getBody(
        "ORDER"
      )}, function () ${getBody("CART")})`,
    ],
  ])("finds the resources of steps with %s", (_, code) => {
    expect(getResolvedResourcesOfStep(parse(code))).toEqual(["order", "cart"])
  })

  it("doesn't repeat resources that are used in the compensation", () => {
    expect(
      getResolvedResourcesOfStep(
        parse(
          `createStep("step", () => ${getBody("ORDER")}, () => ${getBody(
            "ORDER"
          )})`
        )
      )
    ).toEqual(["order"])
  })

  it("falls back to the known resources of the step", () => {
    const stepId = "use-query-graph-step"

    expect(getResolvedResourcesByStepId(stepId)).toEqual(["query"])
    expect(getResolvedResourcesByStepId("other")).toEqual([])
    expect(
      getResolvedResourcesOfStep(parse("createStep(id, invoke)"), stepId)
    ).toEqual(["query"])
    expect(
      getResolvedResourcesOfStep(parse("createStep(id, () => {})"), stepId)
    ).toEqual(["query"])
    expect(getResolvedResourcesOfStep(parse("createStep(id)"))).toEqual([])
  })
})
