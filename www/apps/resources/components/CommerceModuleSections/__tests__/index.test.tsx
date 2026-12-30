import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock data
let sectionsWithItems: string[] = []

// mock functions
const mockUseChildDocs = vi.fn(({ showItems }: { showItems: string[] }) => ({
  items: sectionsWithItems.includes(showItems[0]) ? [{ title: "Item" }] : [],
  component: <div data-testid="section">{showItems[0]}</div>,
}))

// mock components
vi.mock("docs-ui", () => ({
  Hr: () => <hr data-testid="hr" />,
  useChildDocs: (options: { showItems: string[] }) => mockUseChildDocs(options),
}))

import { CommerceModuleSections } from ".."

const getRendered = (container: HTMLElement) =>
  Array.from(container.children).map((element) =>
    element.tagName === "HR" ? "hr" : element.textContent
  )

beforeEach(() => {
  vi.clearAllMocks()
  sectionsWithItems = []
})

describe("rendering", () => {
  test("renders nothing when there are no items", () => {
    const { container } = render(<CommerceModuleSections />)
    expect(container).toBeEmptyDOMElement()
  })

  test("renders all sections in order with separators between them", () => {
    sectionsWithItems = [
      "References",
      "JS SDK",
      "Merchant Guides",
      "Admin Guides",
      "Storefront Guides",
      "Server Guides",
    ]
    const { container } = render(<CommerceModuleSections />)
    expect(getRendered(container)).toEqual([
      "Server Guides",
      "hr",
      "Storefront Guides",
      "hr",
      "Admin Guides",
      "hr",
      "Merchant Guides",
      "hr",
      "JS SDK",
      "hr",
      "References",
    ])
  })

  test("renders only guides without a trailing separator", () => {
    sectionsWithItems = ["Server Guides", "Admin Guides"]
    const { container } = render(<CommerceModuleSections />)
    expect(getRendered(container)).toEqual([
      "Server Guides",
      "hr",
      "Admin Guides",
    ])
  })

  test("renders only references without a leading separator", () => {
    sectionsWithItems = ["References"]
    const { container } = render(<CommerceModuleSections />)
    expect(getRendered(container)).toEqual(["References"])
  })
})
