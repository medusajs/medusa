import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("../Tabs", () => ({
  default: () => <div data-testid="tabs" />,
}))

import HomepageCloudSection from ".."

describe("rendering", () => {
  test("renders the title, illustration, link, and tabs", () => {
    const { getByRole, getByTestId } = render(<HomepageCloudSection />)
    expect(getByRole("heading", { level: 2 })).toHaveTextContent(
      "Everything your store needs to go live, managed for you."
    )
    expect(getByRole("img")).toHaveAccessibleName(
      "Medusa Cloud infrastructure illustration"
    )
    expect(getByRole("link", { name: "[Learn more]" })).toHaveAttribute(
      "href",
      "https://docs.medusajs.com/cloud"
    )
    expect(getByTestId("tabs")).toBeInTheDocument()
  })
})
