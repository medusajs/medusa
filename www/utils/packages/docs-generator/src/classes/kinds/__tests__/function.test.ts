import { describe, expect, it } from "vitest"
import { parseSource } from "../../../__tests__/project.js"
import FunctionKindGenerator from "../function.js"
import MedusaReactHooksKindGenerator from "../medusa-react-hooks.js"

const create = (content: string, Generator = FunctionKindGenerator) => {
  const { sourceFile, ...options } = parseSource(content)

  return {
    node: sourceFile.statements.at(-1)!,
    generator: new Generator(options),
  }
}

describe("FunctionKindGenerator", () => {
  it("allows functions and variables holding arrow functions", () => {
    const isAllowed = (content: string) => {
      const { node, generator } = create(content)
      return generator.isAllowed(node)
    }

    expect(isAllowed("function a() {}")).toBe(true)
    expect(isAllowed("const a = () => {}")).toBe(true)
    expect(isAllowed("const a = 1")).toBe(false)
    expect(isAllowed("class A {}")).toBe(false)
  })

  it("documents the parameters, returns, and example", async () => {
    const { node, generator } = create(`
      interface ProductDTO { id: string }
      interface CreateProductDTO { title: string }
      async function createProducts(data: CreateProductDTO[]): Promise<ProductDTO[]> { return [] }
    `)

    expect(await generator.getDocBlock(node)).toBe(
      [
        "*",
        "This function creates products.",
        "",
        "@param {CreateProductDTO[]} data - The products to be created.",
        "@returns {Promise<ProductDTO[]>} The created products.",
        "",
        "@example",
        "{example-code}",
      ].join("\n * ") + "\n"
    )
  })

  it("documents functions without return data", async () => {
    const { node, generator } = create(
      "const send = async (): Promise<void> => {}"
    )

    expect(await generator.getDocBlock(node)).toContain(
      "@returns {Promise<void>} Resolves when SUMMARY"
    )
  })

  it("only documents commented nodes that have the example placeholder", () => {
    const canDocument = (content: string) => {
      const { node, generator } = create(content)
      return generator.canDocumentNode(node)
    }

    expect(canDocument("function a() {}")).toBe(true)
    expect(canDocument("/** A */\nfunction a() {}")).toBe(false)
    expect(
      canDocument("/**\n * @example\n * {example-code}\n */\nfunction a() {}")
    ).toBe(true)
  })
})

describe("MedusaReactHooksKindGenerator", () => {
  const TYPES = `
    interface UseMutationResult { a: string }
    type UseQueryOptionsWrapper = { b: string }
    type UseMutationOptions<A, B, C> = { a: A; b: B; c: C }
  `

  it("only allows queries and mutations", () => {
    const isAllowed = (content: string) => {
      const { node, generator } = create(
        `${TYPES}${content}`,
        MedusaReactHooksKindGenerator
      )
      return generator.isAllowed(node)
    }

    expect(
      isAllowed("const useA = (options?: UseQueryOptionsWrapper) => {}")
    ).toBe(true)
    expect(isAllowed("const useA = () => ({} as UseMutationResult)")).toBe(true)
    expect(isAllowed("const useA = () => {}")).toBe(false)
  })

  it("adds the category and request type of mutations", async () => {
    const { node, generator } = create(
      `${TYPES}const useA = (options?: UseMutationOptions<Date, Error, string>) => ({} as UseMutationResult)`,
      MedusaReactHooksKindGenerator
    )
    const docBlock = await generator.getDocBlock(
      node as Parameters<MedusaReactHooksKindGenerator["getDocBlock"]>[0]
    )

    expect(docBlock).toContain("@typeParamDefinition string")
    expect(docBlock).toContain("@category Mutations")
  })
})
