import { Documentation } from "react-docgen"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { createProject } from "../../__tests__/project.js"
import TypedocManager, { TsType } from "../typedoc-manager.js"

const INDEX = `
export { First } from "./first"
export { type Item, Button, Select, Strict } from "./components"
`

const COMPONENTS = `
import * as React from "react"
import * as Primitives from "primitives"

export interface Item {
  /**
   * The item's ID.
   */
  id: string
  parent?: Item
}

interface ButtonProps extends React.HTMLAttributes<string> {
  /**
   * The size.
   *
   * @defaultValue small
   */
  size?: "small" | "large"
  /**
   * The items.
   */
  items: Item[]
  /**
   * The pair.
   */
  pair?: [string, null]
  /**
   * Called on change.
   */
  onChange?: (item: Item, ...rest: number[]) => void
  /**
   * Format a value.
   */
  format(value: string): string
  /**
   * The options.
   */
  options?: { deep: boolean }
  /**
   * @ignore
   */
  internal?: string
  undocumented?: string
}

/**
 * A button.
 */
const Button = (props: ButtonProps) => <button />

interface RootProps extends Primitives.RootProps {}
const Root = (props: RootProps) => <a />
const Value = Primitives.Root
const Select = Object.assign(Root, { Value })

interface StrictProps extends Primitives.RootProps {
  /**
   * The label.
   */
  label?: string
}

/**
 * @excludeExternal
 */
const Strict = (props: StrictProps) => <a />

const sum = (a: number) => a

export { Button, Select, Strict }
`

let manager: TypedocManager

beforeAll(async () => {
  const project = createProject({
    "src/index.ts": INDEX,
    "src/components.tsx": COMPONENTS,
  })
  manager = new TypedocManager({ tsconfigPath: project.tsconfigPath })
  await manager.setup(project.src)
})

const fill = (component: string, props?: Documentation["props"]) =>
  manager.tryFillWithTypedocData({ props }, component.split(".")).props!

describe("setup", () => {
  it("doesn't convert the project if it's disabled", async () => {
    const disabled = new TypedocManager({ tsconfigPath: "", disable: true })
    const spec: Documentation = { props: { size: {} } }

    expect(await disabled.setup("src")).toBeUndefined()
    expect(disabled.isProjectSetUp()).toBeFalsy()
    expect(disabled.tryFillWithTypedocData(spec, ["Button"])).toEqual({
      props: { size: {} },
    })
    expect(disabled.resolveChildType("ButtonProps", "size")).toBeNull()
    expect(disabled.isReactComponent("Value")).toBe(false)
  })

  it("throws if the project has compilation errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const project = createProject({
      "src/index.ts": "export const size: string = 1",
    })
    const failing = new TypedocManager({ tsconfigPath: project.tsconfigPath })

    await expect(failing.setup(project.src)).rejects.toThrow(
      "Typedoc failed to convert"
    )
  })
})

describe("tryFillWithTypedocData", () => {
  it("adds the missing documented props", () => {
    const props = fill("Button")

    expect(Object.keys(props).sort()).toEqual([
      "format",
      "items",
      "onChange",
      "options",
      "pair",
      "size",
    ])
    expect(props.size).toEqual({
      description: "The size.",
      required: false,
      defaultValue: undefined,
      tsType: {
        name: "union",
        raw: expect.any(String),
        elements: [
          { name: "literal", value: `"small"` },
          { name: "literal", value: `"large"` },
        ],
      },
    })
    expect(props.items.required).toBe(true)
  })

  it("fills the descriptions of existing props", () => {
    const props = fill("Button", {
      items: { tsType: { name: "Custom" } },
      size: { description: "Custom size. @defaultValue large" },
    })

    expect(props.items).toEqual({
      description: "The items.",
      tsType: { name: "Custom" },
    })
    expect(props.size).toEqual({
      description: "Custom size.",
      defaultValue: { value: "large", computed: false },
    })
  })

  it("keeps the existing default value", () => {
    const defaultValue = { value: `"large"`, computed: false }

    expect(
      fill("Button", {
        size: { description: "Size. @defaultValue small", defaultValue },
      }).size.defaultValue
    ).toEqual(defaultValue)
  })

  it("removes props without a description", () => {
    const props = fill("Button", {
      undocumented: {},
      unknown: {},
      custom: { description: "Custom." },
    })

    expect(props).not.toHaveProperty("undocumented")
    expect(props).not.toHaveProperty("unknown")
    expect(props.custom).toEqual({ description: "Custom." })
  })

  it("removes external props of components with @excludeExternal", () => {
    expect(
      Object.keys(
        fill("Strict", {
          open: { description: "Whether it's open. @keep" },
          orientation: { description: "The orientation." },
        })
      ).sort()
    ).toEqual(["label", "open"])
  })

  it("adds external props of other components", () => {
    expect(Object.keys(fill("Select")).sort()).toEqual(["open", "orientation"])
  })

  it.each(["Missing", "Select.Missing", "First"])(
    "keeps the spec of %s, which can't be resolved",
    (component) => {
      const props = { size: { description: "The size." } }

      expect(fill(component, props)).toEqual(props)
    }
  )
})

describe("tryFillWithTypedocData with unresolved references", () => {
  it("keeps the spec of a child component of the first component", async () => {
    const project = createProject({
      "src/index.ts": `export { Select } from "./select"`,
      "src/select.tsx": `import * as Primitives from "primitives"
const Root = (props: { open?: boolean }) => null
const Value = Primitives.Root
export const Select = Object.assign(Root, { Value })`,
    })
    const unresolved = new TypedocManager({
      tsconfigPath: project.tsconfigPath,
    })
    await unresolved.setup(project.src)
    const spec: Documentation = { props: { open: { description: "Open." } } }

    expect(
      unresolved.tryFillWithTypedocData(spec, ["Select", "Value"])
    ).toEqual({ props: { open: { description: "Open." } } })
  })
})

describe("getTsType", () => {
  const getPropType = (name: string) => fill("Button")[name].tsType as TsType

  it("converts arrays of objects, up to three levels", () => {
    expect(getPropType("items")).toEqual({
      name: "Array",
      raw: "Item[]",
      elements: [
        {
          name: "Item",
          raw: "Item",
          elements: [
            { name: "string" },
            { name: "Item", raw: "Item", elements: expect.any(Array) },
          ],
        },
      ],
    })
  })

  it("converts tuples", () => {
    expect(getPropType("pair")).toEqual({
      name: "tuple",
      raw: "[string, null]",
      elements: [{ name: "string" }, { name: "null" }],
    })
  })

  it("converts functions", () => {
    expect(getPropType("onChange")).toMatchObject({
      name: "signature",
      type: "function",
      signature: {
        arguments: [
          { name: "item", type: { name: "Item" }, rest: false },
          { name: "rest", type: { name: "Array" }, rest: true },
        ],
        return: { name: "void" },
      },
    })
  })

  it("converts methods", () => {
    expect(getPropType("format")).toEqual({
      name: "signature",
      type: "function",
      raw: "(value: string) => string",
      signature: {
        arguments: [{ name: "value", type: { name: "string" }, rest: false }],
        return: { name: "string" },
      },
    })
  })

  it("converts objects", () => {
    expect(getPropType("options")).toMatchObject({
      name: "signature",
      type: "object",
      signature: {
        properties: [
          { key: "deep", value: { name: "boolean" }, description: "" },
        ],
      },
    })
  })

  it("resolves an external alias to its literals", () => {
    expect(manager.resolveChildType("StrictProps", "orientation")).toEqual({
      name: "union",
      raw: expect.any(String),
      elements: [
        { name: "literal", value: `"horizontal"` },
        { name: "literal", value: `"vertical"` },
      ],
    })
  })
})

describe("resolveChildType", () => {
  it("resolves the type of a child", () => {
    expect(manager.resolveChildType("Item", "id")).toEqual({ name: "string" })
  })

  it.each([
    ["Missing", "id"],
    ["Item", "missing"],
    ["ButtonProps", "id"],
  ])("returns null for %s.%s", (parent, child) => {
    expect(manager.resolveChildType(parent, child)).toBeNull()
  })
})

describe("isReactComponent", () => {
  it.each([
    ["Button", true],
    ["Value", true],
    ["sum", false],
    ["Item", false],
    ["Missing", false],
  ])("checks %s", (name, expected) => {
    expect(manager.isReactComponent(name)).toBe(expected)
  })
})

describe("normalizeDescription", () => {
  it.each([
    ["The size.", "The size."],
    ["The size.\n\n@keep", "The size."],
    ["The size.\n\n@ignore", "The size."],
    ["A button.\n\n@excludeExternal", "A button."],
    ["The size.\n\n@defaultValue small", "The size."],
    ["The size.\n\n@keep\n@defaultValue small", "The size."],
    ["@defaultValue small\n@see Other", "@see Other"],
  ])("normalizes %j", (description, expected) => {
    expect(manager.normalizeDescription(description)).toBe(expected)
  })
})

describe("normalizeProps", () => {
  it("removes ignored props and tags in descriptions", () => {
    expect(
      manager.normalizeProps({
        props: {
          size: { description: "The size. @keep\n@defaultValue small" },
          align: {
            description: "The alignment.\n@defaultValue start",
            defaultValue: { value: `"center"`, computed: false },
          },
          internal: { description: "Internal. @ignore" },
          undocumented: { description: "" },
        },
      }).props
    ).toEqual({
      size: {
        description: "The size.",
        defaultValue: { value: "small", computed: false },
      },
      align: {
        description: "The alignment.",
        defaultValue: { value: `"center"`, computed: false },
      },
      undocumented: { description: "" },
    })
  })

  it("supports specs without props", () => {
    expect(manager.normalizeProps({})).toEqual({})
  })
})

describe("getDescriptionDefaultValue", () => {
  it.each([
    ["@defaultValue small", "small"],
    ["The size.\n\n@defaultValue small\n@keep", "small"],
  ])("reads the value from %j", (description, value) => {
    expect(manager.getDescriptionDefaultValue(description)).toEqual({
      value,
      computed: false,
    })
  })

  it.each([undefined, "The size.", "@defaultValue"])(
    "returns undefined for %j",
    (description) => {
      expect(manager.getDescriptionDefaultValue(description)).toBeUndefined()
    }
  )
})

describe("type checks", () => {
  it.each<[TsType, boolean]>([
    [{ name: "Size" }, true],
    [{ name: "string" }, false],
    [{ name: "Size", raw: "Size" }, false],
  ])("checks if %j only has a name", (tsType, expected) => {
    expect(manager.onlyHasName(tsType)).toBe(expected)
  })

  it.each<[TsType, boolean]>([
    [{ name: "Size", raw: "Size" }, true],
    [{ name: "Size", raw: "Size", elements: [] }, true],
    [{ name: "Size", raw: "Size", elements: [{ name: "string" }] }, false],
    [{ name: "Size" }, false],
  ])("checks if the raw type of %j is empty", (tsType, expected) => {
    expect(manager.isRawTypeEmpty(tsType)).toBe(expected)
  })
})
