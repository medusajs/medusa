import { builtinHandlers, parse } from "react-docgen"
import { beforeAll, describe, expect, it } from "vitest"
import { createProject } from "../../__tests__/project.js"
import TypedocManager from "../../classes/typedoc-manager.js"
import argsPropHandler from "../argsPropHandler.js"

const CODE = `import * as React from "react"
import * as Primitives from "primitives"

export type Size = {
  /**
   * The width.
   */
  width: number
}
interface TestProps extends Primitives.RootProps {
  size?: Size
}
const Test = (props: TestProps) => <a />
export { Test }
`

let typedocManager: TypedocManager

beforeAll(async () => {
  const project = createProject({
    "src/index.ts": `export { First } from "./first"\nexport { Test, type Size } from "./test"`,
    "src/test.tsx": CODE,
  })
  typedocManager = new TypedocManager({ tsconfigPath: project.tsconfigPath })
  await typedocManager.setup(project.src)
})

function getProps(component: string, manager?: TypedocManager) {
  const [{ props }] = parse(
    `import * as React from "react"
    interface Props { size?: string; id?: string }
    ${component}`,
    {
      filename: "/file.tsx",
      handlers: [
        builtinHandlers.codeTypeHandler,
        (documentation, path) => argsPropHandler(documentation, path, manager),
      ],
    }
  )

  return props
}

describe("argsPropHandler", () => {
  const params = `{
    /**
     * The size.
     */
    size,
    /**
     * @ignore
     */
    id,
  }`

  it.each([
    ["arrow functions", `export const Test = (${params}: Props) => <a />`],
    [
      "function declarations",
      `export function Test(${params}: Props) { return <a /> }`,
    ],
    [
      "forwardRef",
      `export const Test = React.forwardRef<string, Props>((${params}, ref) => <a />)`,
    ],
  ])("sets descriptions and removes ignored props of %s", (_, component) => {
    expect(getProps(component)).toEqual({
      size: {
        description: "The size.",
        required: false,
        tsType: { name: "string" },
      },
    })
  })

  it("prefers the description of the type", () => {
    expect(
      getProps(`interface TestProps {
        /** From the type. */
        size?: string
      }
      export const Test = ({
        /** From the argument. */
        size
      }: TestProps) => <a />`)
    ).toMatchObject({ size: { description: "From the type." } })
  })

  it("ignores components without destructured props", () => {
    expect(getProps("export const Test = (props: Props) => <a />")).toEqual({
      size: { description: "", required: false, tsType: { name: "string" } },
      id: { description: "", required: false, tsType: { name: "string" } },
    })
    expect(getProps("export const Test = () => <a />")).toBeUndefined()
  })

  it("resolves the type of inherited props using Typedoc", () => {
    expect(
      getProps(
        `export const Test = ({
          /** Whether it's open. */
          open
        }: TestProps) => <a />`,
        typedocManager
      )
    ).toEqual({
      open: { description: "Whether it's open.", tsType: { name: "boolean" } },
    })
  })

  it("resolves types that only have a name using Typedoc", () => {
    expect(
      getProps(
        `import { Size } from "./size"
        export const Test = ({
          /** The size. */
          size
        }: { size: Size }) => <a />`,
        typedocManager
      )
    ).toEqual({
      size: {
        description: "The size.",
        required: true,
        tsType: {
          name: "signature",
          type: "object",
          raw: expect.any(String),
          signature: {
            properties: [
              {
                key: "width",
                value: { name: "number" },
                description: "The width.",
              },
            ],
          },
        },
      },
    })
  })
})
