import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock data
vi.mock("../data", () => ({
  MAX_WHATS_NEW_ITEMS: 4,
  whatsNewItems: [
    { title: "Old", tag: "Docs", date: "2026-01-01", link: "/old" },
    { title: "Oldest", tag: "Docs", date: "2025-01-01", link: "/oldest" },
    { title: "Early", tag: "Docs", earlyAccess: true, link: "/early" },
    { title: "New", tag: "Docs", date: "2026-02-01", link: "/new" },
    { title: "Soon", tag: "Docs", comingSoon: true },
  ],
}))

// mock components
vi.mock("docs-ui", () => ({
  HeadlineTags: () => <div />,
}))
vi.mock("../Row", () => ({
  default: ({
    item,
    position,
    isLast,
  }: {
    item: { title: string }
    position: number
    isLast: boolean
  }) => (
    <div data-testid="row" data-position={position} data-is-last={isLast}>
      {item.title}
    </div>
  ),
}))

import HomepageWhatsNewSection from ".."

describe("rendering", () => {
  test("sorts by coming soon, early access, then date and limits items", () => {
    const { getAllByTestId } = render(<HomepageWhatsNewSection />)
    expect(getAllByTestId("row").map((row) => row.textContent)).toEqual([
      "Soon",
      "Early",
      "New",
      "Old",
    ])
  })

  test("passes the position and marks only the last row as last", () => {
    const { getAllByTestId } = render(<HomepageWhatsNewSection />)
    const rows = getAllByTestId("row")
    expect(rows.map((row) => row.dataset.position)).toEqual([
      "0",
      "1",
      "2",
      "3",
    ])
    expect(rows.map((row) => row.dataset.isLast)).toEqual([
      "false",
      "false",
      "false",
      "true",
    ])
  })
})
