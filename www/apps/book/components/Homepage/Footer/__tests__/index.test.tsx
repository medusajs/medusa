import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
const mockFeedback = vi.fn((props: unknown) => <div data-testid="feedback" />)
vi.mock("../../../Feedback", () => ({
  default: (props: unknown) => mockFeedback(props),
}))

import HomepageFooter from ".."

describe("rendering", () => {
  test("renders feedback for the page", () => {
    const { getByTestId } = render(<HomepageFooter />)
    expect(getByTestId("feedback")).toBeInTheDocument()
    expect(mockFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        question: "Was this page helpful?",
        showDottedSeparator: false,
      })
    )
  })
})
