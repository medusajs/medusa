import { beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockUpdateContact = vi.fn()

vi.mock("loops", () => ({
  LoopsClient: class {
    updateContact = mockUpdateContact
  },
}))

import { subscribeToNewsletter } from "../subscribe"

beforeEach(() => {
  mockUpdateContact.mockReset()
})

describe("subscribeToNewsletter", () => {
  test("subscribes the email", async () => {
    mockUpdateContact.mockResolvedValue({ success: true })
    expect(await subscribeToNewsletter("test@example.com")).toEqual({
      success: true,
    })
    expect(mockUpdateContact).toHaveBeenCalledWith({
      email: "test@example.com",
    })
  })

  test("returns the message of validation errors", async () => {
    mockUpdateContact.mockRejectedValue(new Error("400 - Invalid email"))
    expect(await subscribeToNewsletter("test")).toEqual({
      success: false,
      message: "Invalid email",
    })
  })

  test("hides the message of other errors", async () => {
    mockUpdateContact.mockRejectedValue(new Error("401 - Invalid API key"))
    expect(await subscribeToNewsletter("test@example.com")).toEqual({
      success: false,
      message: "An error occurred. Please try again later.",
    })
  })
})
