import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import HomepageLinksSection from ".."

describe("rendering", () => {
  test.each(["Get Started", "Extend Medusa", "Build with Agents"])(
    "renders the %s section",
    (tag) => {
      const { getByText } = render(<HomepageLinksSection />)
      expect(getByText(`[${tag}]`)).toBeInTheDocument()
    }
  )

  test("renders three links in each section", () => {
    const { getAllByRole } = render(<HomepageLinksSection />)
    expect(getAllByRole("link")).toHaveLength(9)
  })

  test.each([
    ["Sign up", "https://docs.medusajs.com/cloud/first-project"],
    ["Learn the Framework", "/learn"],
    ["Cloud CLI", "https://docs.medusajs.com/cloud/cli"],
  ])("links %s to %s", (name, href) => {
    const { getByRole } = render(<HomepageLinksSection />)
    expect(getByRole("link", { name })).toHaveAttribute("href", href)
  })
})
