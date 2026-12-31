import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import { HomepageHorizontalDottedSeparator } from ".."

describe("rendering", () => {
  test("renders a horizontal separator", () => {
    const { container } = render(<HomepageHorizontalDottedSeparator />)
    expect(container.firstChild).toHaveClass("w-full", "h-px")
  })

  test("passes the class name", () => {
    const { container } = render(
      <HomepageHorizontalDottedSeparator className="test-class" />
    )
    expect(container.firstChild).toHaveClass("test-class")
  })
})
