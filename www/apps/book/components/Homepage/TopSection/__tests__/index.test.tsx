import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import HomepageTopSection from ".."

describe("rendering", () => {
  test("renders the headline and introduction link", () => {
    const { getByRole, getByText } = render(<HomepageTopSection />)
    expect(getByText("[Medusa Documentation]")).toBeInTheDocument()
    expect(getByRole("link", { name: "[Introduction]" })).toHaveAttribute(
      "href",
      "/learn"
    )
  })

  test("renders the title for desktop and mobile", () => {
    const { getByText } = render(<HomepageTopSection />)
    expect(getByText("Commerce Stack with Agents")).toBeInTheDocument()
    expect(
      getByText("Build and Operate your Commerce Stack with Agents")
    ).toBeInTheDocument()
  })
})
