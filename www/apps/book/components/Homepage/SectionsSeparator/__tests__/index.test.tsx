import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import HomepageSectionsSeparator from ".."

describe("rendering", () => {
  test("renders two halves", () => {
    const { container } = render(<HomepageSectionsSeparator />)
    expect(container.querySelectorAll(".w-1\\/2")).toHaveLength(2)
  })
})
