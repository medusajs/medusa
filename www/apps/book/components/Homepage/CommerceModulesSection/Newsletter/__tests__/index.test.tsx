import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("../../../NewsletterForm", () => ({
  default: () => <div data-testid="newsletter-form" />,
}))

import HomepageNewsletter from ".."

describe("rendering", () => {
  test("renders the newsletter's details and form", () => {
    const { container, getByTestId, getByText } = render(<HomepageNewsletter />)
    expect(getByText("Updates delivered monthly")).toBeInTheDocument()
    expect(container.querySelector("svg")).toBeInTheDocument()
    expect(getByTestId("newsletter-form")).toBeInTheDocument()
  })
})
