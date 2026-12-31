import { ReflectionKind } from "typedoc"
import { describe, expect, it } from "vitest"
import { getBlocks, renderReferences } from "./render.js"

describe("data model pages", () => {
  it("lists the data model's properties and relations", async () => {
    const { getPage } = await renderReferences({
      files: {
        "models.ts": `
export interface DMLEntitySchemaBuilder<T> { schema: T }
export interface DmlEntity<T, Name> { entity: T; name: Name }
export interface HasMany<T> { many: T }

/** An item. */
export declare const Item: DmlEntity<DMLEntitySchemaBuilder<{
  /** The item's title. */
  title: string
}>, "item">

/** A cart. */
export declare const Cart: DmlEntity<DMLEntitySchemaBuilder<{
  /** The cart's ID. */
  id: string
  /** The cart's items. */
  items: HasMany<typeof Item>
}>, "cart">
`,
        "other.ts": "export const a = 1",
      },
      entryPoints: ["models.ts", "other.ts"],
      options: {
        allowedProjectDocuments: {
          models: { [ReflectionKind.Variable]: true },
        },
      },
      formatting: { "^models/": { showSourceCodeLink: true } },
    })
    const page = getPage("models/variables/models.Cart/page.json")

    expect(page.blocks.map(({ kind }) => kind)).toEqual([
      "markdown",
      "sourceCodeLink",
      "typeList",
    ])
    expect(getBlocks(page, "typeList")).toMatchObject([
      {
        sectionTitle: "Cart",
        types: [
          { name: "id", description: "The cart's ID." },
          { name: "items", description: "The cart's items." },
        ],
      },
    ])
  })
})
