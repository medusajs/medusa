import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  H2: ({ id, children }: { id: string; children: React.ReactNode }) => (
    <h2 id={id}>{children}</h2>
  ),
  MarkdownContent: ({ children }: { children: string }) => (
    <div data-testid="content">{children}</div>
  ),
}))

import ChangelogEntry from "../Entry"

describe("rendering", () => {
  test("renders the entry's date, title, and content", () => {
    const { getByRole, getByTestId, getByText } = render(
      <ChangelogEntry
        entry={{
          id: "august-10-2026",
          date: "2026-08-10",
          displayDate: "August 10, 2026",
          title: "Custom domains",
          content: "Added custom domains.",
          summary: null,
          image: null,
        }}
      />
    )
    expect(getByText("August 10, 2026")).toBeInTheDocument()
    expect(getByRole("heading", { level: 2 })).toHaveTextContent(
      "Custom domains"
    )
    expect(getByRole("heading")).toHaveAttribute("id", "august-10-2026")
    expect(getByTestId("content")).toHaveTextContent("Added custom domains.")
  })
})
