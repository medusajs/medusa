import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock data
vi.mock("@/config/colors", () => ({
  colors: {
    light: {
      "--tag-blue-text": "blue-text",
      "--tag-blue-icon": "blue-icon",
      "--tag-blue-border": "blue-border",
      "--tag-blue-bg": "blue-bg",
      "--fg-base": "fg-light",
      "--bg-subtle": "bg-subtle-light",
      "--bg-base": "bg-light",
      "--button-neutral": "button-light",
      "--border-base": "border-light",
      "--contrast-fg-primary": "contrast-light",
      "--alpha-250": "alpha-light",
      "--shadow-card": "shadow-light",
    },
    dark: { "--bg-base": "bg-dark" },
  },
}))
let colorMode = "light"

// mock components
vi.mock("docs-ui", () => ({
  CopyButton: ({
    text,
    children,
  }: {
    text: string
    children: React.ReactNode
  }) => (
    <div data-testid="color" data-text={text}>
      {children}
    </div>
  ),
  H2: ({ id, children }: { id: string; children: React.ReactNode }) => (
    <h2 id={id}>{children}</h2>
  ),
  Hr: () => <hr />,
  MarkdownContent: ({ children }: { children: string }) => (
    <div data-testid="description">{children}</div>
  ),
  useColorMode: () => ({ colorMode }),
}))

import { Colors } from ".."

beforeEach(() => {
  colorMode = "light"
})

describe("rendering", () => {
  test("renders sorted sections with separators between them", () => {
    const { container, getAllByRole } = render(<Colors />)
    const headings = getAllByRole("heading")
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Alpha",
      "Background",
      "Border",
      "Button",
      "Contrast",
      "Foreground",
      "Shadow",
      "Tag",
    ])
    expect(container.querySelectorAll("hr")).toHaveLength(headings.length - 1)
  })

  test("renders a description only for alpha and contrast colors", () => {
    const { getAllByTestId } = render(<Colors />)
    expect(
      getAllByTestId("description").map(
        (description) =>
          description.parentElement?.querySelector("h2")?.textContent
      )
    ).toEqual(["Alpha", "Contrast"])
  })

  test("renders the colors sorted and as Tailwind CSS classes", () => {
    const { getAllByTestId } = render(<Colors />)
    expect(
      getAllByTestId("color").map((color) => color.getAttribute("data-text"))
    ).toEqual([
      "bg-ui-alpha-250",
      "bg-ui-bg-base",
      "bg-ui-bg-subtle",
      "border-ui-border-base",
      "bg-ui-button-neutral",
      "bg-ui-contrast-fg-primary",
      "text-ui-fg-base",
      "--shadow-card",
      "bg-ui-tag-blue-bg",
      "border-ui-tag-blue-border",
      "text-ui-tag-blue-icon",
      "text-ui-tag-blue-text",
    ])
  })

  test("renders the colors of the current color mode", () => {
    colorMode = "dark"
    const { getAllByTestId, getByText } = render(<Colors />)
    expect(getAllByTestId("color")).toHaveLength(1)
    expect(getByText("bg-dark")).toBeInTheDocument()
  })
})
