// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RetryEventsPrompt } from "../retry-events-prompt"

const mocks = vi.hoisted(() => ({
  preview: {} as Record<string, unknown>,
  retry: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      return values ? `${key} ${JSON.stringify(values)}` : key
    },
  }),
}))

vi.mock("../../../../hooks/api/events", () => ({
  useRetryFailedEventsPreview: () => mocks.preview,
  useRetryFailedEvents: () => ({ mutateAsync: mocks.retry, isPending: false }),
}))

const selection = { all: true } as const

describe("RetryEventsPrompt", () => {
  afterEach(() => {
    cleanup()
    mocks.retry.mockReset()
  })

  it("names the subscribers of the events that stay failed", () => {
    mocks.preview = {
      count: 9,
      retryable_count: 8,
      missing_subscriber_ids: ["legacy-sync"],
    }
    render(<RetryEventsPrompt selection={selection} onClose={vi.fn()} />)

    screen.getByText('events.retry.titleSome {"count":9,"retryable":8}')
    screen.getByText("legacy-sync")
    screen
      .getByRole("button", { name: 'events.retry.confirm {"count":8}' })
      .click()
    expect(mocks.retry).toHaveBeenCalledWith(selection, expect.anything())
  })

  it("warns about removed subscribers that never handle a retried event", () => {
    mocks.preview = {
      count: 1,
      retryable_count: 1,
      missing_subscriber_ids: [],
      dropped_subscriber_ids: ["legacy-sync"],
    }
    render(<RetryEventsPrompt selection={selection} onClose={vi.fn()} />)

    screen.getByText("legacy-sync")
    screen.getByText(/events\.retry\.dropped /)
  })

  it("warns about unnamed subscribers that may be gone", () => {
    mocks.preview = { count: 2, retryable_count: 2, unverified_count: 1 }
    render(<RetryEventsPrompt selection={selection} onClose={vi.fn()} />)

    screen.getByText(/events\.retry\.unverified /)
  })

  it("can't be confirmed when no event can be retried", () => {
    mocks.preview = {
      count: 1,
      retryable_count: 0,
      missing_subscriber_ids: ["legacy-sync"],
    }
    render(<RetryEventsPrompt selection={selection} onClose={vi.fn()} />)

    expect(
      screen.getAllByRole("button").map((button) => button.textContent)
    ).toEqual(["actions.close"])
  })

  it("can't be confirmed while it checks", () => {
    mocks.preview = { isFetching: true }
    render(<RetryEventsPrompt selection={selection} onClose={vi.fn()} />)

    const button = screen.getByRole("button", { name: "events.actions.retry" })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })
})
