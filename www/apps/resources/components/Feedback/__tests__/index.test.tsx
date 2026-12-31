import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
const mockUiFeedback = vi.fn((props: unknown) => (
  <div data-testid="feedback">Feedback</div>
))
vi.mock("docs-ui", () => ({
  DocsTrackingEvents: { SURVEY: "survey" },
  Feedback: (props: unknown) => mockUiFeedback(props),
}))

import { Feedback } from ".."

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("renders feedback with the survey event and default question", () => {
    const { getByTestId } = render(<Feedback />)
    expect(getByTestId("feedback")).toBeInTheDocument()
    expect(mockUiFeedback).toHaveBeenCalledWith({
      event: "survey",
      question: "Was this page helpful?",
    })
  })

  test("overrides the default question", () => {
    render(<Feedback question="Was this example helpful?" />)
    expect(mockUiFeedback).toHaveBeenCalledWith({
      event: "survey",
      question: "Was this example helpful?",
    })
  })

  test("passes other props to the feedback component", () => {
    render(<Feedback className="my-2" showDottedSeparator={false} />)
    expect(mockUiFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        className: "my-2",
        showDottedSeparator: false,
      })
    )
  })
})
