import { beforeEach, describe, expect, it, vi } from "vitest"
import { createProject } from "../../../__tests__/project.js"
import DocblockGenerator from "../docblock.js"

const FILE_PATH = "packages/core/types/src/product.ts"

// stands in for the ESLint version that's installed in the monorepo's root.
const ESLINT_MODULE = `exports.ESLint = class {
  async lintText(text) {
    return [{ output: text.replace("var ", "const ") }]
  }
}`

const generate = async (content: string, options = {}, file = FILE_PATH) => {
  const project = createProject({
    [file]: content,
    ".prettierrc": JSON.stringify({ semi: false }),
    "package.json": "{}",
    "node_modules/eslint/index.js": ESLINT_MODULE,
  })
  await new DocblockGenerator({
    paths: [project.resolve(file)],
    ...options,
  }).run()

  return project.read(file)
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("DocblockGenerator", () => {
  it("adds TSDocs to interfaces and their properties", async () => {
    expect(await generate("export interface ProductDTO { id: string }")).toBe(
      `/**
 * The product details.
 */
export interface ProductDTO {
  /**
   * The ID of the product.
   */
  id: string
}
`
    )
  })

  it("keeps existing comments", async () => {
    const content = await generate(
      "/** Custom. */\nexport interface ProductDTO {\n  /** Custom ID. */\n  id: string\n}\n"
    )

    expect(content).toContain("/** Custom. */")
    expect(content).toContain("/** Custom ID. */")
    expect(content).not.toContain("The product details.")
  })

  it("keeps dollar signs in the file's content", async () => {
    expect(
      await generate("export const price = (a: number) => `$${a} $& $$`")
    ).toContain("`$${a} $& $$`")
  })

  it("applies the monorepo's ESLint fixes", async () => {
    expect(await generate("export var a = 1")).toContain("export const a = 1")
  })

  it("doesn't change the file in a dry run", async () => {
    const content = "export interface ProductDTO { id: string }"

    expect(await generate(content, { dryRun: true })).toBe(content)
  })

  it.each([
    "packages/medusa/src/api/admin/route.ts",
    "packages/modules/product/src/models/product.ts",
  ])("ignores %s", async (file) => {
    const content = "export interface ProductDTO { id: string }"

    expect(await generate(content, {}, file)).toBe(content)
  })
})
