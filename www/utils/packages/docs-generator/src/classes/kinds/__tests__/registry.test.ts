import ts from "typescript"
import { describe, expect, it } from "vitest"
import {
  createProject,
  findNamed,
  parseSource,
} from "../../../__tests__/project.js"
import KindsRegistry from "../registry.js"

const create = (content: string) => {
  createProject()
  const { sourceFile, ...options } = parseSource(content)

  return { sourceFile, registry: new KindsRegistry(options) }
}

describe("KindsRegistry", () => {
  it.each([
    [
      "export function GET(req: MedusaRequest, res: MedusaResponse) {}",
      "GET",
      "oas",
    ],
    ["function a() {}", "a", "function"],
    ["interface ProductDTO { id: string }", "id", "dto-property"],
    ["interface Product { id: string }", "id", "default"],
    ["type A = string", "A", "default"],
  ])("retrieves the generator of a node in %s", (content, name, expected) => {
    const { sourceFile, registry } = create(content)

    expect(registry.getKindGenerator(findNamed(sourceFile, name))?.name).toBe(
      expected
    )
  })

  it("retrieves the source file generator", () => {
    const { sourceFile, registry } = create("const a = 1")

    expect(registry.getKindGenerator(sourceFile)?.name).toBe("source-file")
  })

  it("doesn't have a generator for other nodes", () => {
    const { sourceFile, registry } = create("a()")

    expect(registry.hasGenerator(sourceFile.statements[0])).toBe(false)
  })

  it("retrieves a generator by its name", () => {
    const { registry } = create("")

    expect(registry.getKindGeneratorByName("function")?.name).toBe("function")
    expect(registry.getKindGeneratorByName("missing")).toBe(undefined)
  })
})

describe("DTOPropertyGenerator", () => {
  const getDocBlock = async (property: string) => {
    const { sourceFile, registry } = create(`
      interface ProductVariantDTO { id: string }
      interface ProductDTO { ${property} }
    `)
    const node = findNamed(sourceFile, "field") as ts.PropertySignature

    return await registry.getKindGenerator(node)!.getDocBlock(node)
  }

  it.each([
    ["field: string", "The field of the product."],
    ["field: boolean", "Whether the product field."],
    ["field: ProductVariantDTO", "The associated product variant."],
  ])("documents %s", async (property, expected) => {
    expect(await getDocBlock(property)).toBe(`*\n * ${expected}\n`)
  })
})

describe("SourceFileKindGenerator", () => {
  it("doesn't document files without a custom namespace", async () => {
    const { sourceFile, registry } = create("export const a = 1")

    expect(
      await registry.getKindGenerator(sourceFile)!.getDocBlock(sourceFile)
    ).toBe("")
  })
})
