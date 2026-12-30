import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  Footer: ({
    showPagination,
    feedbackComponent,
    editComponent,
  }: {
    showPagination: boolean
    feedbackComponent: React.ReactNode
    editComponent: React.ReactNode
  }) => (
    <div data-testid="footer" data-show-pagination={showPagination}>
      {feedbackComponent}
      {editComponent}
    </div>
  ),
}))
vi.mock("../../Feedback", () => ({
  default: ({ className }: { className?: string }) => (
    <div data-testid="feedback" className={className} />
  ),
}))
vi.mock("../../EditButton", () => ({
  default: () => <div data-testid="edit-button" />,
}))

import Footer from ".."

describe("rendering", () => {
  test("renders footer with pagination, feedback, and edit button", () => {
    const { getByTestId } = render(<Footer />)
    const footer = getByTestId("footer")
    expect(footer).toHaveAttribute("data-show-pagination", "true")
    expect(footer).toContainElement(getByTestId("feedback"))
    expect(footer).toContainElement(getByTestId("edit-button"))
    expect(getByTestId("feedback")).toHaveClass("my-2")
  })
})
