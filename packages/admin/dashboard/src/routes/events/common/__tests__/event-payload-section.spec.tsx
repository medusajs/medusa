// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EventPayloadSection } from "../event-payload-section"

const mocks = vi.hoisted(() => ({
  canReveal: true,
  isAudited: false,
  reveal: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../hooks/use-resource-permissions", () => ({
  useEventPayloadPermissions: () => ({ canRead: mocks.canReveal }),
}))

vi.mock("../../../../hooks/api/modules", () => ({
  AUDIT_MODULE_KEY: "audit",
  useIsModuleInstalled: () => ({ isInstalled: mocks.isAudited }),
}))

vi.mock("../../../../hooks/api/events", () => ({
  useRevealEventPayload: (_id: string, status: string) => ({
    mutateAsync: (...args: unknown[]) => mocks.reveal(status, ...args),
    isPending: false,
  }),
}))

const event = {
  id: "evbus_1",
  data: { token: "[hidden]" },
} as unknown as HttpTypes.AdminFailedEventDetail

describe("EventPayloadSection", () => {
  afterEach(() => {
    cleanup()
    mocks.canReveal = true
    mocks.isAudited = false
    mocks.reveal.mockReset()
  })

  it("shows the full payload once revealed, until it's hidden again", async () => {
    mocks.reveal.mockImplementation(async (_status, _, { onSuccess }) =>
      onSuccess({ payload: { data: { token: "secret" }, metadata: null } })
    )
    render(<EventPayloadSection event={event} />)

    expect(screen.queryByText(/secret/)).toBeNull()
    fireEvent.click(screen.getByText("events.payload.revealAction"))
    await screen.findByText(/secret/)
    fireEvent.click(screen.getByText("events.payload.hideAction"))
    expect(screen.queryByText(/secret/)).toBeNull()
  })

  it.each([
    ["failed", event],
    ["delivered", { ...event, delivered_at: "2026-12-24T00:00:00.000Z" }],
  ])("reveals the payload of a %s event", (status, shown) => {
    render(<EventPayloadSection event={shown} />)

    fireEvent.click(screen.getByText("events.payload.revealAction"))
    expect(mocks.reveal.mock.calls[0][0]).toBe(status)
  })

  it("can't be revealed without the permission", () => {
    mocks.canReveal = false
    render(<EventPayloadSection event={event} />)

    screen.getByText("events.payload.forbidden")
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("tells that revealing is recorded when the Audit Module is installed", () => {
    mocks.isAudited = true
    render(<EventPayloadSection event={event} />)

    screen.getByText("events.payload.hiddenAudited")
  })
})
