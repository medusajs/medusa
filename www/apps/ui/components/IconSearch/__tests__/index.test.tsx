import React from "react"
import { describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock components
vi.mock("@medusajs/icons", () => ({
  default: {},
  ArrowDown: () => <svg />,
  ArrowUp: () => <svg />,
  ShoppingCart: () => <svg />,
}))
vi.mock("@medusajs/ui", () => ({
  Container: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input {...props} />
  ),
  Text: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock("docs-ui", () => ({
  CopyButton: ({
    text,
    children,
  }: {
    text: string
    children: React.ReactNode
  }) => (
    <div data-testid="icon" data-text={text}>
      {children}
    </div>
  ),
}))

import { IconSearch } from ".."

const search = (query: string) => {
  const result = render(<IconSearch />)
  fireEvent.change(result.getByRole("searchbox"), { target: { value: query } })

  return {
    ...result,
    names: result
      .queryAllByTestId("icon")
      .map((icon) => icon.getAttribute("data-text")),
  }
}

describe("rendering", () => {
  test("renders all named icons by default", () => {
    const { getAllByTestId, getByText } = render(<IconSearch />)
    expect(
      getAllByTestId("icon").map((icon) => icon.getAttribute("data-text"))
    ).toEqual(["ArrowDown", "ArrowUp", "ShoppingCart"])
    expect(getByText("Icon named ShoppingCart")).toBeInTheDocument()
  })
})

describe("searching", () => {
  test.each([
    ["Arrow", ["ArrowDown", "ArrowUp"]],
    ["arrowd", ["ArrowDown"]],
    ["  shopping  ", ["ShoppingCart"]],
  ])("filters icons by '%s'", (query, expected) => {
    expect(search(query).names).toEqual(expected)
  })

  test("matches only the start of the icon's name", () => {
    expect(search("Cart").names).toEqual([])
  })

  test.each(["unknown", "(", ".*", "["])(
    "renders a message when no icons match '%s'",
    (query) => {
      const { container, names } = search(query)
      expect(names).toEqual([])
      expect(container).toHaveTextContent(`No results found for ${query}`)
    }
  )
})
