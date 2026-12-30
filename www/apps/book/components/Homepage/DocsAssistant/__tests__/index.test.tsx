import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock functions
const mockSetChatOpened = vi.fn()
const mockSubmitQuery = vi.fn()

// mock components
vi.mock("docs-ui", () => ({
  Button: ({
    onClick,
    disabled,
    children,
  }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button data-testid="submit" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  HeadlineTags: () => <div />,
  useAiAssistant: () => ({
    setChatOpened: mockSetChatOpened,
    submitQuery: mockSubmitQuery,
  }),
}))

import HomepageDocsAssistant from ".."

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("disables submitting without a question", () => {
    const { getByTestId } = render(<HomepageDocsAssistant />)
    expect(getByTestId("submit")).toBeDisabled()
  })

  test("hides the placeholder while the input is focused", () => {
    const { getByRole } = render(<HomepageDocsAssistant />)
    const input = getByRole("textbox")
    const placeholder = "How do I get started with Medusa?"
    expect(input).toHaveAttribute("placeholder", placeholder)
    fireEvent.focus(input)
    expect(input).toHaveAttribute("placeholder", "")
    fireEvent.blur(input)
    expect(input).toHaveAttribute("placeholder", placeholder)
  })
})

describe("submitting", () => {
  test.each([
    [
      "the button is clicked",
      (_: HTMLElement, button: HTMLElement) => fireEvent.click(button),
    ],
    [
      "Enter is pressed",
      (input: HTMLElement) => fireEvent.keyDown(input, { key: "Enter" }),
    ],
  ])("submits the question when %s", (_, submit) => {
    const { getByRole, getByTestId } = render(<HomepageDocsAssistant />)
    const input = getByRole("textbox")
    fireEvent.change(input, { target: { value: "What is a module?" } })
    submit(input, getByTestId("submit"))

    expect(mockSubmitQuery).toHaveBeenCalledOnce()
    expect(mockSubmitQuery).toHaveBeenCalledWith("What is a module?")
    expect(mockSetChatOpened).toHaveBeenCalledWith(true)
    expect(input).toHaveValue("")
  })

  test("doesn't submit when Shift+Enter is pressed", () => {
    const { getByRole } = render(<HomepageDocsAssistant />)
    const input = getByRole("textbox")
    fireEvent.change(input, { target: { value: "What is a module?" } })
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true })
    expect(mockSubmitQuery).not.toHaveBeenCalled()
    expect(input).toHaveValue("What is a module?")
  })

  test("submits a suggested question", () => {
    const { getByText } = render(<HomepageDocsAssistant />)
    fireEvent.click(getByText("What is Medusa?"))
    expect(mockSubmitQuery).toHaveBeenCalledWith("What is Medusa?")
    expect(mockSetChatOpened).toHaveBeenCalledWith(true)
  })
})
