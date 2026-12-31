import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  H3: ({ id, children }: { id: string; children: React.ReactNode }) => (
    <h3 id={id}>{children}</h3>
  ),
  MarkdownContent: ({ children }: { children: string }) => (
    <div data-testid="description">{children}</div>
  ),
}))
vi.mock("../../MDXComponents", () => ({ default: {} }))
vi.mock("../../PropsTable", () => ({
  PropTable: ({ props }: { props: Record<string, unknown> }) => (
    <div data-testid="props">{Object.keys(props).join(", ")}</div>
  ),
}))
const mockFeedback = vi.fn((props: unknown) => <div data-testid="feedback" />)
vi.mock("../../Feedback", () => ({
  default: (props: unknown) => mockFeedback(props),
}))

import { ComponentReference } from ".."

const specsSrc = JSON.stringify([
  {
    displayName: "Tabs",
    description: "The tabs component.",
    props: { value: {}, onChange: {} },
  },
  { displayName: "Tabs.List", props: {} },
])

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("renders nothing without specs", () => {
    const { container } = render(<ComponentReference mainComponent="Tabs" />)
    expect(container).toBeEmptyDOMElement()
  })

  test("renders nothing when the component isn't in the specs", () => {
    const { container } = render(
      <ComponentReference mainComponent="Unknown" specsSrc={specsSrc} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  test("renders only the main component without a heading by default", () => {
    const { getByTestId, queryByRole } = render(
      <ComponentReference mainComponent="Tabs" specsSrc={specsSrc} />
    )
    expect(getByTestId("description")).toHaveTextContent("The tabs component.")
    expect(getByTestId("props")).toHaveTextContent("value, onChange")
    expect(queryByRole("heading")).not.toBeInTheDocument()
  })

  test("renders headings for multiple components", () => {
    const { getAllByRole, getAllByTestId } = render(
      <ComponentReference
        mainComponent="Tabs"
        componentsToShow={["Tabs", "Tabs.List"]}
        specsSrc={specsSrc}
      />
    )
    const headings = getAllByRole("heading")
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Tabs",
      "Tabs.List",
    ])
    expect(headings.map((heading) => heading.id)).toEqual(["Tabs", "Tabs.List"])
    expect(getAllByTestId("props")).toHaveLength(1)
  })
})

describe("feedback", () => {
  test("renders feedback for components with props", () => {
    render(<ComponentReference mainComponent="Tabs" specsSrc={specsSrc} />)
    expect(mockFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ title: "props of Tabs" })
    )
  })

  test("hides feedback", () => {
    const { queryByTestId } = render(
      <ComponentReference
        mainComponent="Tabs"
        specsSrc={specsSrc}
        hideFeedback
      />
    )
    expect(queryByTestId("feedback")).not.toBeInTheDocument()
  })
})
