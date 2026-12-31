import ts from "typescript"
import { describe, expect, it } from "vitest"
import { findNamed, parseSource } from "../../../__tests__/project.js"
import DefaultKindGenerator from "../default.js"

const create = (content: string) => {
  const { sourceFile, ...options } = parseSource(content)

  return { sourceFile, generator: new DefaultKindGenerator(options) }
}

const getDocBlock = async (content: string, name: string) => {
  const { sourceFile, generator } = create(content)

  return await generator.getDocBlock(findNamed(sourceFile, name))
}

describe("getDocBlock", () => {
  it("adds the tags of enums and types", async () => {
    expect(await getDocBlock("enum Status { A }", "Status")).toContain("@enum")
    expect(
      await getDocBlock("type ProductDTO = { id: string }", "ProductDTO")
    ).toBe("*\n * @interface\n * \n * The product details.\n")
  })

  it("uses the placeholder if there's no summary", async () => {
    expect(await getDocBlock("class Unknown {}", "Unknown")).toBe(
      "*\n * SUMMARY\n"
    )
  })

  it("uses the comment of the property's type", async () => {
    expect(
      await getDocBlock(
        "/** The status. */\ninterface Status { a: string }\ninterface A { status: Status }",
        "status"
      )
    ).toContain("The status.")
  })
})

describe("getCommonDocs", () => {
  const getCommonDocs = (content: string, name: string) => {
    const { sourceFile, generator } = create(content)

    return generator.getCommonDocs(findNamed(sourceFile, name))
  }

  it.each([
    ["class A { private field: string }"],
    ["class A { protected field: string }"],
  ])("ignores the property in %s", (content) => {
    expect(getCommonDocs(content, "field")).toBe("@ignore")
  })

  it("ignores names that start with an underscore", () => {
    expect(getCommonDocs("class A { _field: string }", "_field")).toBe(
      "@ignore"
    )
  })

  it("doesn't ignore public properties", () => {
    expect(getCommonDocs("class A { public field: string }", "field")).toBe("")
  })

  it.each([
    ["1", "@defaultValue 1"],
    [`"a"`, `@defaultValue "a"`],
    ["false", "@defaultValue false"],
    ["[]", ""],
  ])("adds the default value %s", (value, expected) => {
    expect(getCommonDocs(`class A { field = ${value} }`, "field")).toBe(
      expected
    )
  })

  it("adds tags for decorators and entities", () => {
    expect(
      getCommonDocs(
        "class A { @FeatureFlagEntity('a') field: string }",
        "field"
      )
    ).toBe("@featureFlag [flag_name]")
    expect(
      getCommonDocs(
        "class BaseEntity {}\nclass Soft extends BaseEntity {}\nclass B extends Soft {}\nclass A { field: B }",
        "field"
      )
    ).toBe("@expandable")
  })
})

describe("canDocumentNode", () => {
  it("only documents nodes without comments", () => {
    const { sourceFile, generator } = create("/** A */\nclass A {}\nclass B {}")

    expect(generator.canDocumentNode(findNamed(sourceFile, "A"))).toBe(false)
    expect(generator.canDocumentNode(findNamed(sourceFile, "B"))).toBe(true)
  })
})

describe("isAllowed", () => {
  it("checks the kind and the ignore tag", () => {
    const { sourceFile, generator } = create(
      "class A {}\n/** @ignore */\nclass B {}\nfunction C() {}"
    )

    expect(
      ["A", "B", "C"].map((name) =>
        generator.isAllowed(findNamed(sourceFile, name))
      )
    ).toEqual([true, false, false])
  })
})

describe("getInformationFromTags", () => {
  it("retrieves the tags' comments", () => {
    const { sourceFile, generator } = create(`
      /**
       * Summary.
       * @since 2.0.0
       * @deprecated Use another.
       * @featureFlag flag
       * @example a()
       */
      function A() {}
    `)
    const tags = generator.getInformationFromTags(findNamed(sourceFile, "A"))

    expect(
      [
        tags.sinceTag,
        tags.deprecatedTag,
        tags.featureFlagTag,
        tags.example,
      ].map((tag) => generator.formatJSDocTag(tag as ts.JSDocTag))
    ).toEqual(["2.0.0", "Use another.", "flag", "a()"])
  })
})
