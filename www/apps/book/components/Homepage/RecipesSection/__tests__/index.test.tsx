import React from "react"
import { describe, expect, test } from "vitest"
import { render, within } from "@testing-library/react"

import HomepageRecipesSection from ".."

describe("rendering", () => {
  test("links to all recipes", () => {
    const { getByRole } = render(<HomepageRecipesSection />)
    expect(getByRole("link", { name: "[View all]" })).toHaveAttribute(
      "href",
      "https://docs.medusajs.com/resources/recipes"
    )
  })

  test.each([
    ["Marketplace", "marketplace/examples/vendors"],
    ["ERP", "erp"],
    ["Bundled Products", "bundled-products/examples/standard"],
    ["Subscriptions", "subscriptions/examples/standard"],
    ["Restaurant-Delivery", "marketplace/examples/restaurant-delivery"],
    ["Digital Products", "digital-products/examples/standard"],
  ])("renders the %s card", (title, path) => {
    const { getByRole } = render(<HomepageRecipesSection />)
    const card = getByRole("heading", { level: 3, name: title }).closest(
      ".group"
    ) as HTMLElement
    expect(card.querySelector("svg")).toBeInTheDocument()
    expect(within(card).getByRole("link")).toHaveAttribute(
      "href",
      `https://docs.medusajs.com/resources/recipes/${path}`
    )
  })
})
