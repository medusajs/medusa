import React from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { act, fireEvent, render } from "@testing-library/react"

// mock functions
const mockSubscribeToNewsletter = vi.fn()

vi.mock("../../../../utils/subscribe", () => ({
  subscribeToNewsletter: (email: string) => mockSubscribeToNewsletter(email),
}))

import HomepageNewsletterForm from ".."

const SUCCESS_MESSAGE = "You've been subscribed to the newsletter!"

const submitEmail = async (container: HTMLElement, email: string) => {
  fireEvent.change(container.querySelector("input")!, {
    target: { value: email },
  })
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!)
  })
}

beforeEach(() => {
  mockSubscribeToNewsletter.mockReset()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("rendering", () => {
  test("renders the form and passes the class name", () => {
    const { container, getByPlaceholderText, getByRole } = render(
      <HomepageNewsletterForm className="test-class" />
    )
    expect(container.firstChild).toHaveClass("test-class")
    expect(getByPlaceholderText("Enter your email")).not.toHaveFocus()
    expect(getByRole("button")).toBeEnabled()
  })

  test("focuses the input when autoFocus is enabled", () => {
    const { getByPlaceholderText } = render(
      <HomepageNewsletterForm autoFocus />
    )
    expect(getByPlaceholderText("Enter your email")).toHaveFocus()
  })
})

describe("submitting", () => {
  test("subscribes the email, clears the input, then hides the message", async () => {
    mockSubscribeToNewsletter.mockResolvedValue({ success: true })
    const { container, getByText, queryByText } = render(
      <HomepageNewsletterForm />
    )
    await submitEmail(container, "test@example.com")

    expect(mockSubscribeToNewsletter).toHaveBeenCalledWith("test@example.com")
    expect(getByText(SUCCESS_MESSAGE)).toBeInTheDocument()
    expect(container.querySelector("input")).toHaveValue("")

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(queryByText(SUCCESS_MESSAGE)).not.toBeInTheDocument()
  })

  test.each([
    ["the returned message", "Invalid email", "Invalid email"],
    [
      "a default message",
      undefined,
      "An error occurred. Please try again later.",
    ],
  ])("keeps the email and shows %s on error", async (_, message, expected) => {
    mockSubscribeToNewsletter.mockResolvedValue({ success: false, message })
    const { container, getByText } = render(<HomepageNewsletterForm />)
    await submitEmail(container, "test@example.com")

    expect(container.querySelector("input")).toHaveValue("test@example.com")
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(getByText(expected)).toBeInTheDocument()
  })

  test("disables the button while subscribing", async () => {
    let resolveSubscribe: (value: unknown) => void = () => {}
    mockSubscribeToNewsletter.mockReturnValue(
      new Promise((resolve) => {
        resolveSubscribe = resolve
      })
    )
    const { container, getByRole } = render(<HomepageNewsletterForm />)
    await submitEmail(container, "test@example.com")
    expect(getByRole("button")).toBeDisabled()

    await act(async () => {
      resolveSubscribe({ success: true })
    })
    expect(getByRole("button")).toBeEnabled()
  })
})
