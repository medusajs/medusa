import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", async () => {
  const actual = await vi.importActual<typeof import("docs-ui")>("docs-ui")
  return {
    InlineCode: ({ children }: { children: React.ReactNode }) => (
      <code>{children}</code>
    ),
    Table: actual.Table,
    Tooltip: ({
      content,
      tooltipChildren,
      children,
    }: {
      content?: string
      tooltipChildren?: React.ReactNode
      children: React.ReactNode
    }) => (
      <div>
        {children}
        <div data-testid="tooltip">{content || tooltipChildren}</div>
      </div>
    ),
  }
})

import { HookTable } from ".."

describe("props table", () => {
  test("renders headers for props", () => {
    const { getAllByRole } = render(<HookTable props={[]} />)
    expect(
      getAllByRole("columnheader").map((header) => header.textContent)
    ).toEqual(["Name", "Type", "Default"])
  })

  test("renders the prop's name, type, default, and description", () => {
    const { getAllByRole, getByTestId } = render(
      <HookTable
        props={[
          {
            value: "open",
            type: "boolean",
            default: "false",
            description: "Whether it's open.",
          },
        ]}
      />
    )
    const cells = getAllByRole("cell")
    expect(cells[0]).toHaveTextContent("open")
    expect(cells[0]).toContainElement(getByTestId("tooltip"))
    expect(getByTestId("tooltip")).toHaveTextContent("Whether it's open.")
    expect(cells[1].textContent).toBe("boolean")
    expect(cells[2].textContent).toBe("false")
  })

  test("renders a dash without a default value", () => {
    const { getAllByRole } = render(
      <HookTable props={[{ value: "open", type: "boolean" }]} />
    )
    expect(getAllByRole("cell")[2].textContent?.trim()).toBe("-")
  })
})

describe("return table", () => {
  test("renders the description in its own column", () => {
    const { getAllByRole, queryByTestId } = render(
      <HookTable
        props={[
          { value: "state", type: "boolean", description: "The state." },
          { value: "toggle", type: "string" },
        ]}
        isReturn
      />
    )
    expect(getAllByRole("columnheader")[2]).toHaveTextContent("Description")
    const cells = getAllByRole("cell")
    expect(cells[2].textContent).toBe("The state.")
    expect(cells[5].textContent?.trim()).toBe("-")
    expect(queryByTestId("tooltip")).not.toBeInTheDocument()
  })
})

describe("complex types", () => {
  test.each([
    [
      "enum",
      { type: "enum" as const, values: ["small", "large"] },
      "enum",
      '"small" | "large"',
    ],
    [
      "object",
      { type: "object" as const, name: "ToggleState", shape: "{ a: string }" },
      "ToggleState",
      "{ a: string }",
    ],
    [
      "function",
      { type: "function" as const, signature: "() => void" },
      "function",
      "() => void",
    ],
  ])("renders the %s type with its details", (_, type, text, tooltip) => {
    const { getByTestId, getByText } = render(
      <HookTable props={[{ value: "prop", type }]} />
    )
    expect(getByText(text, { selector: "span" })).toBeInTheDocument()
    expect(getByTestId("tooltip")).toHaveTextContent(tooltip)
  })
})
