import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock data
let isMobile = false

// mock components
vi.mock("docs-ui", () => ({
  HeadlineTags: ({ tags }: { tags: [string, { link: string }] }) => (
    <a href={tags[1].link}>{tags[0]}</a>
  ),
  ShadedBlock: () => <div />,
  useMobile: () => ({ isMobile }),
}))

import HomepageCloudTabs from ".."

beforeEach(() => {
  isMobile = false
})

describe("rendering", () => {
  test("expands the first tab by default", () => {
    const { getAllByRole, getByText } = render(<HomepageCloudTabs />)
    const expanded = getAllByRole("button", { expanded: true })
    expect(expanded).toHaveLength(1)
    expect(expanded[0]).toHaveTextContent("Deployments")
    expect(getByText(/Push to GitHub and go live/)).toBeInTheDocument()
  })

  test.each([
    ["Deployments", "deployments", "Deployments"],
    ["Preview environments", "environments/preview", "Preview environments"],
    ["Medusa Payments", "payments", "Medusa Payments"],
    ["Medusa Search", "search", "Medusa Search"],
    ["Medusa Emails", "emails", "Medusa Emails"],
    ["Monitoring", "monitoring", "Monitoring"],
    ["Enterprise security", "enterprise", "Enterprise security"],
  ])("shows the %s tab when selected", (title, path, illustration) => {
    const { getByRole } = render(<HomepageCloudTabs />)
    fireEvent.click(getByRole("button", { name: new RegExp(title) }))
    expect(getByRole("button", { expanded: true })).toHaveTextContent(title)
    expect(getByRole("link")).toHaveAttribute(
      "href",
      `https://docs.medusajs.com/cloud/${path}`
    )
    expect(getByRole("img")).toHaveAccessibleName(
      `${illustration} illustration`
    )
  })
})

describe("mobile", () => {
  test("renders the illustration below the selected tab", () => {
    isMobile = true
    const { getAllByRole, getByRole } = render(<HomepageCloudTabs />)
    const tabs = getAllByRole("button")
    fireEvent.click(tabs[1])
    const illustration = getByRole("img")
    expect(tabs[1].compareDocumentPosition(illustration)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
    expect(tabs[2].compareDocumentPosition(illustration)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING
    )
  })
})
