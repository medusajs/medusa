import ts from "typescript"
import { describe, expect, it } from "vitest"
import Helper from "../helper.js"

const helper = new Helper()

function parseExpression(code: string): ts.Expression {
  const sourceFile = ts.createSourceFile(
    "index.ts",
    code,
    ts.ScriptTarget.Latest,
    true
  )

  return (sourceFile.statements[0] as ts.ExpressionStatement).expression
}

describe("normalizeName", () => {
  it.each([
    ["createOrderStep", "createOrderStep"],
    [`"create-order"`, "create-order"],
    ["orderWorkflow.runAsStep", "orderWorkflow"],
    ["when({ input }, () => true).then", "when"],
    ["step.config({ name })", "step"],
  ])("normalizes %s", (name, expected) => {
    expect(helper.normalizeName(name)).toBe(expected)
  })
})

describe("getStepType", () => {
  it.each([
    [`createWorkflow("order", () => {})`, "workflowStep"],
    [`createHook("created", {})`, "hook"],
    ["when({}, () => true)", "when"],
    [`createStep("create", () => {})`, "step"],
  ])("gets the type of %s", (code, expected) => {
    const type = helper.getStepType(parseExpression(code) as ts.CallExpression)

    expect(type).toBe(expected)
    expect(helper.getModifier(type)).toBe(`@${expected}`)
  })
})

describe("getConfiguredName", () => {
  it.each([
    [`step().config({ name: "renamed" })`, "renamed"],
    [`step().config({ async: true })`, undefined],
    ["step().config({ name })", undefined],
    ["step().config(options)", undefined],
    [`step().other({ name: "renamed" })`, undefined],
  ])("gets the name in %s", (code, expected) => {
    const { expression } = parseExpression(code) as ts.CallExpression
    const step = (expression as ts.PropertyAccessExpression).expression

    expect(helper.getConfiguredName(step as ts.CallExpression)).toBe(expected)
  })

  it("returns nothing for steps that aren't configured", () => {
    expect(
      helper.getConfiguredName(parseExpression("step()") as ts.CallExpression)
    ).toBeUndefined()
  })
})

describe("getIdentifierExpression", () => {
  it("finds the innermost identifier", () => {
    expect(
      helper.getIdentifierExpression(parseExpression("(step().config({}))"))
        ?.text
    ).toBe("step")
    expect(
      helper.getIdentifierExpression(parseExpression(`"text"`))
    ).toBeUndefined()
  })
})
