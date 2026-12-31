import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock data
let isCopied = false

// mock components
vi.mock("docs-ui", () => ({
  CopyButton: ({
    text,
    children,
  }: {
    text: string
    children: (props: { isCopied: boolean }) => React.ReactNode
  }) => (
    <button data-testid="copy-button" data-text={text}>
      {children({ isCopied })}
    </button>
  ),
  HeadlineTags: () => <div />,
}))
vi.mock("@medusajs/icons", () => ({
  CheckMini: () => <svg data-testid="copied-icon" />,
  SquareTwoStack: () => <svg data-testid="copy-icon" />,
}))

import HomepageStartPrompt from ".."

beforeEach(() => {
  isCopied = false
})

describe("rendering", () => {
  test("copies the same prompt that it shows", () => {
    const { getByTestId, getByText } = render(<HomepageStartPrompt />)
    const prompt = getByTestId("copy-button").getAttribute("data-text")!
    expect(prompt).toContain("https://docs.medusajs.com/start")
    expect(getByText(prompt)).toBeInTheDocument()
  })

  test("renders the copy icon by default", () => {
    const { getByTestId, queryByTestId } = render(<HomepageStartPrompt />)
    expect(getByTestId("copy-icon")).toBeInTheDocument()
    expect(queryByTestId("copied-icon")).not.toBeInTheDocument()
  })

  test("renders the copied icon after copying", () => {
    isCopied = true
    const { getByTestId, queryByTestId } = render(<HomepageStartPrompt />)
    expect(getByTestId("copied-icon")).toBeInTheDocument()
    expect(queryByTestId("copy-icon")).not.toBeInTheDocument()
  })

  test("renders the icons of the supported agents", () => {
    const { container } = render(<HomepageStartPrompt />)
    expect(container.querySelectorAll("svg:not([data-testid])")).toHaveLength(6)
  })
})
