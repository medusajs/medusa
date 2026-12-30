import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", async () => {
  const actual = await vi.importActual<typeof import("docs-ui")>("docs-ui")
  return {
    InlineCode: ({ children }: { children: React.ReactNode }) => (
      <code data-testid="inline-code">{children}</code>
    ),
    MarkdownContent: ({ children }: { children: string }) => (
      <span>{children}</span>
    ),
    Table: actual.Table,
    Tooltip: ({
      tooltipChildren,
      children,
    }: {
      tooltipChildren: React.ReactNode
      children: React.ReactNode
    }) => (
      <div>
        {children}
        <div data-testid="tooltip">{tooltipChildren}</div>
      </div>
    ),
  }
})

import { PropTable } from ".."
import type { PropData } from "@/types/ui"

const renderProp = (propData: unknown) => {
  const result = render(<PropTable props={{ prop: propData as PropData }} />)
  const [name, type, defaultValue] = result.getAllByRole("cell")

  return { ...result, name, type, defaultValue }
}

describe("rendering", () => {
  test("renders a row for each prop", () => {
    const { getAllByRole } = render(
      <PropTable
        props={{
          open: { tsType: { name: "boolean" } } as PropData,
          size: { tsType: { name: "string" } } as PropData,
        }}
      />
    )
    expect(
      getAllByRole("columnheader").map((header) => header.textContent)
    ).toEqual(["Prop", "Type", "Default"])
    expect(getAllByRole("row")).toHaveLength(3)
  })

  test("renders the description and default value", () => {
    const { name, type, defaultValue, getByTestId } = renderProp({
      tsType: { name: "boolean" },
      description: "Whether it's open.",
      defaultValue: { value: "false", computed: false },
    })
    expect(name).toContainElement(getByTestId("tooltip"))
    expect(getByTestId("tooltip")).toHaveTextContent("Whether it's open.")
    expect(type.textContent).toBe("boolean")
    expect(defaultValue.textContent).toBe("false")
  })

  test("renders a dash without a default value", () => {
    const { defaultValue, queryByTestId } = renderProp({
      tsType: { name: "boolean" },
    })
    expect(defaultValue.textContent?.trim()).toBe("-")
    expect(queryByTestId("tooltip")).not.toBeInTheDocument()
  })

  test("renders an empty type when the prop has none", () => {
    const { type } = renderProp({})
    expect(type.textContent).toBe("")
  })
})

describe("types", () => {
  test("renders an object signature with its properties", () => {
    const { getByText, getByTestId } = renderProp({
      tsType: {
        name: "signature",
        type: "object",
        raw: "{ id: string; count: number }",
        signature: {
          properties: [
            { key: "id", value: { name: "string" } },
            { key: "count", value: { name: "number" } },
          ],
        },
      },
    })
    expect(getByText("object")).toBeInTheDocument()
    expect(getByTestId("tooltip").textContent).toBe(
      "{\n  id: string\n  count: number\n}"
    )
  })

  test("renders a function signature with its raw type", () => {
    const { getByText, getByTestId } = renderProp({
      tsType: {
        name: "signature",
        type: "function",
        raw: "(open: boolean) => void",
        signature: { arguments: [], return: { name: "void" } },
      },
    })
    expect(getByText("function")).toBeInTheDocument()
    expect(getByTestId("tooltip").textContent).toBe("(open: boolean) => void")
  })

  test("renders an array with its elements and unescapes its raw type", () => {
    const { getByText, getByTestId } = renderProp({
      tsType: {
        name: "Array",
        raw: "Array&#60;string \\| number&#62;",
        elements: [{ name: "string" }, { name: "number" }],
      },
    })
    expect(getByText("Array<string | number>")).toBeInTheDocument()
    expect(getByTestId("tooltip").textContent).toBe("string | number")
  })

  test("renders a React type without its prefix or a tooltip", () => {
    const { type, queryByTestId } = renderProp({
      tsType: { name: "ReactReactNode", raw: "React.ReactNode" },
    })
    expect(type.textContent).toBe("ReactNode")
    expect(queryByTestId("tooltip")).not.toBeInTheDocument()
  })

  test("renders a union with separators and copyable literals", () => {
    const { type, getAllByTestId, getByTestId } = renderProp({
      tsType: {
        name: "union",
        raw: '"small" | "large" | number | Date',
        elements: [
          { name: "literal", value: '"small"' },
          { name: "literal", value: '"large"' },
          { name: "number" },
          { name: "Date", raw: "Date<Raw>" },
        ],
      },
    })
    expect(
      Array.from(type.querySelectorAll("code")).map((code) => code.textContent)
    ).toEqual(['"small"', '"large"', "number", "Date"])
    expect(
      getAllByTestId("inline-code").map((code) => code.textContent)
    ).toEqual(["prop", '"small"', '"large"'])
    expect(getByTestId("tooltip").textContent).toBe("Date<Raw>")
    expect(type.textContent?.match(/\|/g)).toHaveLength(3)
  })

  test("renders a signature within a union", () => {
    const { type, getByTestId } = renderProp({
      tsType: {
        name: "union",
        raw: "string | (() => void)",
        elements: [
          { name: "string" },
          {
            name: "signature",
            type: "function",
            raw: "() => void",
            signature: { arguments: [], return: { name: "void" } },
          },
        ],
      },
    })
    expect(type).toHaveTextContent("function")
    expect(getByTestId("tooltip").textContent).toBe("() => void")
  })
})
