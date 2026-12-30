import { builtinHandlers, parse } from "react-docgen"
import { describe, expect, it } from "vitest"
import TypedocManager from "../../classes/typedoc-manager.js"
import CustomResolver from "../custom-resolver.js"

function resolveNames(code: string, reactComponents: string[] = []) {
  const typedocManager = {
    isReactComponent: (name: string) => reactComponents.includes(name),
  } as TypedocManager

  return parse(`import * as React from "react"\n${code}`, {
    filename: "/file.tsx",
    resolver: new CustomResolver(typedocManager),
    handlers: [builtinHandlers.displayNameHandler],
  }).map(({ displayName }) => displayName)
}

describe("CustomResolver", () => {
  it.each([
    ["arrow functions", "const Test = () => <a />"],
    ["function declarations", "function Test() { return <a /> }"],
    ["function expressions", "const Test = function () { return <a /> }"],
    [
      "class declarations",
      "class Test extends React.Component { render() { return <a /> } }",
    ],
    ["forwardRef", "const Test = React.forwardRef((props, ref) => <a />)"],
    [
      "forwardRef of a variable",
      `const Inner = (props, ref) => <a />
      const Test = React.forwardRef(Inner)`,
    ],
    ["createClass", `const Test = React.createClass({ displayName: "Test" })`],
  ])("finds components created with %s", (_, code) => {
    expect(resolveNames(code)).toEqual(["Test"])
  })

  it("finds all components of a file", () => {
    expect(
      resolveNames("const A = () => <a />\nexport const B = () => <b />")
    ).toEqual(["A", "B"])
  })

  it("finds variables that reference another library's component", () => {
    expect(
      resolveNames(
        `const Value = Primitive.Value
        Value.displayName = "Select.Value"`,
        ["Value"]
      )
    ).toEqual(["Select.Value"])
  })

  it.each([
    ["variables that aren't components", "const value = Primitive.value", []],
    ["identifiers", "const Value = Other", ["Value"]],
    ["functions", "const sum = (a, b) => a + b", []],
    ["other classes", "class Store { get() { return 1 } }", []],
  ])("ignores %s", (_, code, reactComponents) => {
    expect(() => resolveNames(code, reactComponents)).toThrow(
      "No suitable component definition found"
    )
  })
})
