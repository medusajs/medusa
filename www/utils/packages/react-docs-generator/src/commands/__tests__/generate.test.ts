import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createProject, Project } from "../../__tests__/project.js"
import generate from "../generate.js"

const FILES = {
  "src/index.ts": `export { First } from "./first"
export { Button } from "./button"
export { Select } from "./select"`,
  "src/button.tsx": `import * as React from "react"

interface ButtonProps extends React.HTMLAttributes<string> {
  size?: "small" | "large"
  /**
   * Whether it's loading.
   */
  isLoading?: boolean
  /**
   * An internal prop.
   *
   * @ignore
   */
  internal?: string
}

/**
 * A button.
 *
 * @excludeExternal
 */
const Button = React.forwardRef<string, ButtonProps>(
  (
    {
      /**
       * The size.
       */
      size = "small",
      className,
    }: ButtonProps,
    ref
  ) => <button className={className}>{size}</button>
)
Button.displayName = "Button"

export { Button }`,
  "src/select.tsx": `import * as React from "react"
import * as Primitives from "primitives"

interface RootProps extends Primitives.RootProps {}

const Root = (props: RootProps) => <a />
Root.displayName = "Select"

/**
 * The value.
 */
const Value = Primitives.Root
Value.displayName = "Select.Value"

const Content = ({
  /**
   * The alignment.
   *
   * @defaultValue center
   */
  align,
}: { align?: string }) => <a>{align}</a>
Content.displayName = "Select.Content"

const Select = Object.assign(Root, { Value, Content })

export { Select }`,
}

let project: Project

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  project = createProject(FILES)
})

afterEach(() => {
  vi.restoreAllMocks()
})

const run = (options: Partial<Parameters<typeof generate>[0]> = {}) =>
  generate({
    src: project.src,
    output: project.output,
    tsconfigPath: project.tsconfigPath,
    disableTypedoc: false,
    verboseTypedoc: false,
    ...options,
  })

const readSpec = (name: string) =>
  JSON.parse(project.read(`output/${name}.json`))

describe("generate", () => {
  it("generates the spec of a component", async () => {
    await run()

    expect(readSpec("Button/Button")).toEqual({
      description: "A button.",
      displayName: "Button",
      methods: [],
      props: {
        size: {
          description: "The size.",
          required: false,
          defaultValue: { value: `"small"`, computed: false },
          tsType: {
            name: "union",
            raw: `"small" | "large"`,
            elements: [
              { name: "literal", value: `"small"` },
              { name: "literal", value: `"large"` },
            ],
          },
        },
        isLoading: {
          description: "Whether it's loading.",
          required: false,
          tsType: { name: "boolean" },
        },
      },
    })
  })

  it("groups the specs of child components with their parent", async () => {
    await run()

    expect(Object.keys(readSpec("Select/Select").props).sort()).toEqual([
      "open",
      "orientation",
    ])
    expect(readSpec("Select/Select.Value").description).toBe("The value.")
  })

  it("normalizes props that Typedoc can't resolve", async () => {
    await run()

    expect(readSpec("Select/Select.Content").props.align).toMatchObject({
      description: "The alignment.",
      defaultValue: { value: "center", computed: false },
    })
  })

  it("generates specs without Typedoc", async () => {
    await run({ disableTypedoc: true, tsconfigPath: "missing.json" })

    const { props } = readSpec("Button/Button")
    expect(props.size.description).toBe("The size.")
    expect(props).not.toHaveProperty("internal")
    expect(project.exists("output/Select/Select.Value.json")).toBe(false)
  })

  it("generates the specs of a single file", async () => {
    await run({ src: project.resolve("src/button.tsx"), disableTypedoc: true })

    expect(project.exists("output/Button/Button.json")).toBe(true)
    expect(project.exists("output/Select")).toBe(false)
  })

  it("creates nested output directories", async () => {
    await run({
      output: project.resolve("output/nested/specs"),
      disableTypedoc: true,
    })

    expect(project.exists("output/nested/specs/Button/Button.json")).toBe(true)
  })

  it("only removes existing specs with the clean option", async () => {
    project.write("output/Old/Old.json", "{}")

    await run({ disableTypedoc: true })
    expect(project.exists("output/Old/Old.json")).toBe(true)

    await run({ disableTypedoc: true, clean: true })
    expect(project.exists("output/Old/Old.json")).toBe(false)
    expect(project.exists("output/Button/Button.json")).toBe(true)
  })

  it("keeps existing specs if Typedoc fails", async () => {
    project.write("output/Old/Old.json", "{}")
    project.write("src/invalid.ts", "export const size: string = 1")

    await expect(run({ clean: true })).rejects.toThrow(
      "Typedoc failed to convert"
    )
    expect(project.exists("output/Old/Old.json")).toBe(true)
  })

  it("continues if a file can't be parsed", async () => {
    const filePath = project.write("src/a-invalid.tsx", "const = <")
    await run({ disableTypedoc: true })

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(`Failed to parse ${filePath}`)
    )
    expect(project.exists("output/Button/Button.json")).toBe(true)
  })
})
