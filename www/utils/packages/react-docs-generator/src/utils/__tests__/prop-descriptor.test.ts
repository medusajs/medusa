import { PropDescriptor } from "react-docgen/dist/Documentation.js"
import { describe, expect, it } from "vitest"
import emptyPropDescriptor from "../empty-prop-descriptor.js"
import isEmptyPropDescriptor from "../is-empty-prop-descriptor.js"

describe("emptyPropDescriptor", () => {
  it("removes all fields of the same object", () => {
    const descriptor: PropDescriptor = {
      description: "The size.",
      required: true,
      tsType: { name: "string" },
    }
    emptyPropDescriptor(descriptor)

    expect(descriptor).toEqual({})
  })
})

describe("isEmptyPropDescriptor", () => {
  it.each<[string, PropDescriptor, boolean]>([
    ["no fields", {}, true],
    ["an empty description", { description: "" }, true],
    ["an empty type", { tsType: {} as PropDescriptor["tsType"] }, true],
    ["a description", { description: "The size." }, false],
    ["a type", { description: "", tsType: { name: "string" } }, false],
    ["a boolean field", { required: false }, false],
  ])("checks a descriptor with %s", (_, descriptor, expected) => {
    expect(isEmptyPropDescriptor(descriptor)).toBe(expected)
  })
})
