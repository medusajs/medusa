import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import HomepageFrameworkSection from ".."

describe("rendering", () => {
  test("renders the title, icon, and learn more link", () => {
    const { container, getByRole } = render(<HomepageFrameworkSection />)
    expect(getByRole("heading", { level: 2 })).toHaveTextContent(
      "A digital commerce platform with a built-in framework"
    )
    expect(container.querySelector("svg")).toBeInTheDocument()
    expect(getByRole("link", { name: "[Learn more]" })).toHaveAttribute(
      "href",
      "/learn/fundamentals/framework"
    )
  })
})
