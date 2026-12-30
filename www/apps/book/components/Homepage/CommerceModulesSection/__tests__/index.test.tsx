import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render, within } from "@testing-library/react"

// mock components
vi.mock("../Newsletter", () => ({
  default: () => <div data-testid="newsletter" />,
}))

import HomepageCommerceModulesSection from ".."

describe("rendering", () => {
  test("renders the title and newsletter", () => {
    const { getByRole, getByTestId } = render(
      <HomepageCommerceModulesSection />
    )
    expect(getByRole("heading", { level: 2 })).toHaveTextContent(
      "Commerce Modules"
    )
    expect(getByTestId("newsletter")).toBeInTheDocument()
  })

  test.each([
    ["Cart & Purchase", ["cart", "payment", "customer"]],
    ["Merchandising", ["pricing", "promotion", "product"]],
    ["Fulfillment", ["order", "inventory", "fulfillment", "stock-location"]],
    ["Regions & Channels", ["region", "sales-channel", "tax", "currency"]],
    ["User Access", ["api-key", "user", "auth"]],
  ])("renders the modules of the %s section", (title, modules) => {
    const { getByText } = render(<HomepageCommerceModulesSection />)
    const section = getByText(`[${title}]`).closest(".py-2") as HTMLElement
    expect(
      within(section)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(modules.map((name) => `/resources/commerce-modules/${name}`))
  })
})
