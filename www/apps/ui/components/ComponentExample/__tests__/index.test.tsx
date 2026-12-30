import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  CodeBlock: ({ source, lang }: { source: string; lang: string }) => (
    <pre data-testid="code" data-lang={lang}>
      {source}
    </pre>
  ),
}))
vi.mock("@/specs/examples.mjs", () => ({
  ExampleRegistry: {
    "button-demo": { component: () => <div data-testid="preview" /> },
  },
}))
const mockFeedback = vi.fn((props: unknown) => <div data-testid="feedback" />)
vi.mock("@/components/Feedback", () => ({
  default: (props: unknown) => mockFeedback(props),
}))

import { ComponentExample } from ".."

const Code = (_: { codeLinesJSON: string }) => null
const code = <Code codeLinesJSON={JSON.stringify(["line 1", "line 2"])} />

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("renders the preview by default", () => {
    const { getByTestId, queryByTestId } = render(
      <ComponentExample name="button-demo">{code}</ComponentExample>
    )
    expect(getByTestId("preview")).toBeInTheDocument()
    expect(getByTestId("preview").parentElement).toHaveClass("items-center")
    expect(queryByTestId("code")).not.toBeInTheDocument()
  })

  test("disables centering the preview", () => {
    const { getByTestId } = render(
      <ComponentExample name="button-demo" disableCenterAlignPreview>
        {code}
      </ComponentExample>
    )
    expect(getByTestId("preview").parentElement).not.toHaveClass("items-center")
  })

  test("renders a message when the example isn't found", () => {
    const { getByText } = render(
      <ComponentExample name="unknown">{code}</ComponentExample>
    )
    expect(
      getByText("Component unknown not found in registry")
    ).toBeInTheDocument()
  })

  test("renders the code when its tab is selected", () => {
    const { getByRole, getByTestId, queryByTestId } = render(
      <ComponentExample name="button-demo">{code}</ComponentExample>
    )
    fireEvent.mouseDown(getByRole("tab", { name: "Code" }), { button: 0 })
    expect(getByTestId("code").textContent).toBe("line 1\nline 2")
    expect(getByTestId("code")).toHaveAttribute("data-lang", "tsx")
    expect(queryByTestId("preview")).not.toBeInTheDocument()
  })
})

describe("feedback", () => {
  test("renders feedback for the example", () => {
    render(<ComponentExample name="button-demo">{code}</ComponentExample>)
    expect(mockFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "example button-demo",
        question: "Was this example helpful?",
      })
    )
  })

  test("hides feedback", () => {
    const { queryByTestId } = render(
      <ComponentExample name="button-demo" hideFeedback>
        {code}
      </ComponentExample>
    )
    expect(queryByTestId("feedback")).not.toBeInTheDocument()
  })
})
