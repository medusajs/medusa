import { DeclarationReflection } from "typedoc"
import { describe, expect, it, vi } from "vitest"
import { load } from "../parse-oas-schema-plugin.js"
import { convert } from "./project.js"
import { getSummary } from "./tree.js"

async function convertItem(source: string) {
  const { project } = await convert({ load, files: { "index.ts": source } })
  const item = project.getChildByName("Item") as DeclarationReflection
  const getProperty = (name: string) =>
    (item.type?.type === "reflection"
      ? item.type.declaration.getChildByName(name)
      : item.getChildByName(name)) as DeclarationReflection

  return { item, getProperty }
}

const SCHEMA = `/**
 * @schema Item
 * type: object
 * description: "An item."
 * properties:
 *   id:
 *     description: The ID.
 *     type: string
 *   status:
 *     description: The status.
 *     default: draft
 *   parent:
 *     description: The parent.
 *     x-expandable: "parent"
 *     x-featureFlag: "nested"
 */`

const MEMBERS = `{
  id: string
  /** Existing. */
  status: string
  parent?: string
  other: string
}`

describe("parse-oas-schema-plugin", () => {
  it.each([
    ["type alias", `${SCHEMA}\nexport type Item = ${MEMBERS}`],
    ["interface", `${SCHEMA}\nexport interface Item ${MEMBERS}`],
    ["schema after", `export declare class Item ${MEMBERS}\n${SCHEMA}\n`],
  ])("documents a type using its schema: %s", async (_name, source) => {
    const { item, getProperty } = await convertItem(source)

    expect(getSummary(item.comment)).toBe("An item.")
    expect(item.comment?.getTag("@schema")).toBeUndefined()
    expect(getSummary(getProperty("id").comment)).toBe("The ID.")
    expect(getSummary(getProperty("status").comment)).toBe("Existing.")
    expect(getProperty("status").defaultValue).toBe("draft")
    expect(getProperty("other").comment).toBeUndefined()

    const parent = getProperty("parent").comment
    expect(parent?.hasModifier("@expandable")).toBe(true)
    expect(parent?.getTag("@featureFlag")?.content[0].text).toBe("nested")
  })

  it("shows type aliases as interfaces", async () => {
    const { item } = await convertItem(
      `${SCHEMA}\nexport type Item = ${MEMBERS}`
    )

    expect(item.comment?.hasModifier("@interface")).toBe(true)
  })

  it.each(["allOf", "oneOf"])("reads properties in %s", async (key) => {
    const { getProperty } = await convertItem(`/**
 * @schema Item
 * ${key}:
 *   - properties:
 *       id:
 *         description: The ID.
 *   - properties:
 *       other:
 *         description: The other.
 */
export type Item = ${MEMBERS}`)

    expect(getSummary(getProperty("id").comment)).toBe("The ID.")
    expect(getSummary(getProperty("other").comment)).toBe("The other.")
  })

  it("ignores malformed schemas", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const { item } = await convertItem(`export declare class Item ${MEMBERS}
/**
 * @schema Item
 * description: "unclosed
 */
`)

    expect(item.comment).toBeUndefined()
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Error parsing schema Item")
    )
    error.mockRestore()
  })
})
