import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

const files = {
  "apps/resources/app/cart/page.mdx":
    "---\ntags:\n  - cart\n  - name: Store Guide\n    label: Custom Label\n---\n\n# Cart ${pageNumber}\n",
  "apps/resources/app/cart/_partial.mdx":
    "---\ntags:\n  - cart\n---\n\n# Partial\n",
  "apps/resources/app/order/page.mdx":
    "---\nslug: /new-order\nsidebar_label: Orders\ntags:\n  - cart\n---\n\n# Order\n",
  "apps/resources/app/no-tags/page.mdx": "# No Tags\n",
  "apps/resources/references/createCart/page.json": JSON.stringify({
    slug: "/references/createCart",
    title: "createCart",
    frontmatter: { tags: ["cart"] },
  }),
  "apps/ui/app/button/page.mdx": "---\ntags:\n  - button\n---\n\n# Button\n",
  "packages/tags/src/tags/old.ts": "",
}

let root: string
const tagsDir = () => path.join(root, "packages/tags/src/tags")
const readTag = (file: string) =>
  readFileSync(path.join(tagsDir(), file), "utf-8")

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), "tags-"))
  Object.entries(files).forEach(([file, content]) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  })
  vi.spyOn(process, "cwd").mockReturnValue(path.join(root, "packages/tags"))

  const { generateTags } = await import("../utils/generate-tags.js")
  await generateTags()
})

afterAll(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true })
})

describe("generateTags", () => {
  it("replaces the existing tags", () => {
    expect(existsSync(path.join(tagsDir(), "old.ts"))).toBe(false)
    expect(readdirSync(tagsDir()).sort()).toEqual([
      "button.ts",
      "cart.ts",
      "index.ts",
      "store-guide.ts",
    ])
  })

  it("writes the pages of a tag", () => {
    const prefix = "export const cart = "
    const content = readTag("cart.ts")
    expect(content.startsWith(prefix)).toBe(true)
    const items = JSON.parse(content.replace(prefix, ""))
    expect(items).toHaveLength(3)
    expect(items).toEqual(
      expect.arrayContaining([
        { title: "Cart", path: "https://docs.medusajs.com/resources/cart" },
        {
          title: "Orders",
          path: "https://docs.medusajs.com/resources/new-order",
        },
        {
          title: "createCart",
          path: "https://docs.medusajs.com/resources/references/createCart",
        },
      ])
    )
  })

  it("uses a valid variable name and the tag's label", () => {
    const content = readTag("store-guide.ts")
    expect(content).toContain("export const storeGuide = ")
    expect(content).toContain('"title": "Custom Label"')
  })

  it("exports all the tags", () => {
    expect(readTag("index.ts")).toContain('export * from "./cart.js"\n')
    expect(readTag("index.ts")).toContain('export * from "./store-guide.js"\n')
  })
})
