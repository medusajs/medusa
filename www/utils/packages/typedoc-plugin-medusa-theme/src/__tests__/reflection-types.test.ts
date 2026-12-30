import { DeclarationReflection, ProjectReflection } from "typedoc"
import { describe, expect, it } from "vitest"
import type { Parameter } from "../types.js"
import reflectionFormatter, {
  getTableHeaders,
} from "../utils/reflection-formatter.js"
import { getReflectionTypeParameters } from "../utils/reflection-type-parameters.js"
import { render } from "./render.js"

const files = {
  "index.ts": `
/** An item. */
export interface Item {
  /** The item's title. */
  title: string
}

export interface Types {
  array: Item[]
  generic: Promise<Item>
  intersection: Item & { count: number }
  nothing: undefined | void
  object: { count: number }
  primitive: string
  reference: Item
  tuple: [Item, string]
}

export interface Input {
  /**
   * The item | product.
   * @defaultValue null
   */
  item?: Item
  /**
   * The quantity.
   * @featureFlag quantities
   * @expandable
   * @example
   * 10
   */
  quantity: number
}
`,
}

const getNames = (items: Parameter[]): unknown[] =>
  items.map(({ name, children }) => {
    return children?.length ? [name, getNames(children)] : name
  })

const getChild = (project: ProjectReflection, name: string) =>
  project.getChildByName(name) as DeclarationReflection

describe("getReflectionTypeParameters", () => {
  it("retrieves the nested items of each type", async () => {
    const { project } = await render({ files })
    const getItems = (name: string, options = {}) =>
      getNames(
        getReflectionTypeParameters({
          reflectionType: getChild(project, `Types.${name}`).type!,
          project,
          ...options,
        })
      )

    expect(getItems("array")).toEqual([["Item[]", ["title"]]])
    expect(getItems("generic")).toEqual([["Promise", ["title"]]])
    expect(getItems("intersection")).toEqual([["Item", ["title"]], "count"])
    expect(getItems("nothing")).toEqual([])
    expect(getItems("object")).toEqual(["count"])
    expect(getItems("primitive")).toEqual(["string"])
    expect(getItems("reference")).toEqual(["title"])
    expect(getItems("reference", { wrapObject: true })).toEqual([
      ["Item", ["title"]],
    ])
    expect(getItems("tuple")).toEqual([
      ["[Item, string]", [["Item", ["title"]], "string"]],
    ])
  })

  it("stops at the maximum level", async () => {
    const { project } = await render({ files })

    expect(
      getNames(
        getReflectionTypeParameters({
          reflectionType: getChild(project, "Types.generic").type!,
          project,
          maxLevel: 1,
        })
      )
    ).toEqual(["Promise"])
  })
})

describe("reflectionFormatter", () => {
  it("formats a reflection as a component", async () => {
    const { project } = await render({ files })
    const format = (name: string) =>
      reflectionFormatter({
        reflection: getChild(project, name),
        type: "component",
      })

    expect(format("Input.quantity")).toEqual({
      name: "quantity",
      type: "`number`",
      description: "The quantity.",
      optional: false,
      defaultValue: "",
      example: "10",
      expandable: true,
      featureFlag: "quantities",
      children: [],
    })
    expect(format("Input.item")).toMatchObject({
      optional: true,
      defaultValue: "null",
      children: [{ name: "title" }],
    })
  })

  it("formats a reflection as a list", async () => {
    const { project } = await render({ files })

    expect(
      reflectionFormatter({
        reflection: getChild(project, "Input.item"),
        type: "list",
      })
    ).toMatch(
      /^- `item`: \(optional,default: null\) The item \\\| product\..* It accepts the following properties:\n\t- `title`: The item's title\.$/
    )
  })

  it("formats a reflection as a table row", async () => {
    const { project } = await render({ files })
    const quantity = getChild(project, "Input.quantity")

    expect(reflectionFormatter({ reflection: quantity })).toMatch(
      /^\| `quantity` \| `number` \| The quantity\./
    )
    expect(getTableHeaders([quantity], true)).toEqual([
      "Name",
      "Type",
      "Description",
    ])
  })
})
