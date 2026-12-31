import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("@/specs/hooks", () => ({
  HookRegistry: {
    usePromptReturn: { table: () => <div data-testid="table" /> },
  },
}))
const mockFeedback = vi.fn((props: unknown) => <div data-testid="feedback" />)
vi.mock("../../Feedback", () => ({
  default: (props: unknown) => mockFeedback(props),
}))

import { HookValues } from ".."

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("renders the hook's table and feedback", () => {
    const { getByTestId } = render(<HookValues hook="usePromptReturn" />)
    expect(getByTestId("table")).toBeInTheDocument()
    expect(mockFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ title: "props of usePromptReturn" })
    )
  })

  test("hides feedback", () => {
    const { queryByTestId } = render(
      <HookValues hook="usePromptReturn" hideFeedback />
    )
    expect(queryByTestId("feedback")).not.toBeInTheDocument()
  })

  test("renders a message when the hook isn't found", () => {
    const { container, queryByTestId } = render(
      <HookValues hook="useUnknown" />
    )
    expect(container).toHaveTextContent("No API reference found for useUnknown")
    expect(queryByTestId("table")).not.toBeInTheDocument()
  })
})
