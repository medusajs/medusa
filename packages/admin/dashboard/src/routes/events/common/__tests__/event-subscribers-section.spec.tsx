// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EventSubscribersSection } from "../event-subscribers-section"

const mocks = vi.hoisted(() => ({ canRead: true }))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../hooks/use-resource-permissions", () => ({
  useEventPayloadPermissions: () => ({ canRead: mocks.canRead }),
}))

const failedEvent = (stack: string | null) => {
  const error = { message: "down", stack }
  return {
    errors: [{ subscriber_id: "email", ...error }],
    subscribers: [{ id: "email", status: "failed", registered: true, error }],
  } as unknown as HttpTypes.AdminFailedEventDetail
}

describe("EventSubscribersSection", () => {
  afterEach(cleanup)

  it("shows the stack trace", () => {
    mocks.canRead = true
    render(<EventSubscribersSection event={failedEvent("Error: at send")} />)

    screen.getByText("Error: at send")
    expect(screen.queryByText("events.detail.stacksHidden")).toBeNull()
  })

  it("shows the earlier failure of a subscriber that handled a delivered event", () => {
    mocks.canRead = true
    const event = failedEvent(null)
    render(
      <EventSubscribersSection
        event={
          {
            ...event,
            delivered_at: "2026-12-24T00:00:00.000Z",
            subscribers: [{ ...event.subscribers[0], status: "succeeded" }],
          } as unknown as HttpTypes.AdminDeliveredEventDetail
        }
      />
    )

    screen.getByText("events.detail.subscriberStatus.succeeded")
    screen.getByText("events.detail.failedBefore")
    screen.getByText("down")
    expect(screen.queryByText("events.detail.wontRunAgain")).toBeNull()
  })

  it("shows the message, and why there's no stack trace, without the permission", () => {
    mocks.canRead = false
    render(<EventSubscribersSection event={failedEvent(null)} />)

    screen.getByText("down")
    screen.getByText("events.detail.stacksHidden")
  })
})
