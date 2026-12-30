import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock functions
const mockSetModalProps = vi.fn()
const mockTrack = vi.fn()

// mock components
vi.mock("docs-ui", () => ({
  DocsTrackingEvents: { WHATS_NEW_ITEM_CLICK: "whats_new_item_click" },
  useAnalytics: () => ({ track: mockTrack }),
  useModal: () => ({ setModalProps: mockSetModalProps }),
}))
vi.mock("next/link", () => ({
  default: ({
    onClick,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      {...props}
      onClick={(e) => {
        e.preventDefault()
        onClick?.(e)
      }}
    />
  ),
}))
vi.mock("../../../NewsletterForm", () => ({
  default: ({ autoFocus }: { autoFocus?: boolean }) => (
    <div data-testid="newsletter-form" data-auto-focus={autoFocus} />
  ),
}))

import HomepageWhatsNewRow from ".."
import type { WhatsNewItem } from "../../data"

const releasedItem: WhatsNewItem = {
  title: "Audit logs",
  tag: "Medusa Cloud",
  date: "2026-11-06",
  link: "/audit-logs",
}
const earlyAccessItem: WhatsNewItem = {
  title: "Agents",
  tag: "Medusa Cloud",
  earlyAccess: true,
  link: "/agents",
}
const comingSoonItem: WhatsNewItem = {
  title: "Bundles",
  tag: "Framework",
  comingSoon: true,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("renders a released item as a link with its date", () => {
    const { getByRole, getByText } = render(
      <HomepageWhatsNewRow item={releasedItem} position={0} isLast={false} />
    )
    expect(getByRole("link")).toHaveAttribute("href", "/audit-logs")
    expect(getByRole("heading")).toHaveTextContent("Audit logs")
    expect(getByText("06 Nov 2026")).toBeInTheDocument()
    expect(getByText("Medusa Cloud")).toBeInTheDocument()
  })

  test("renders an early access item as a link with a label", () => {
    const { getByRole, getByText } = render(
      <HomepageWhatsNewRow item={earlyAccessItem} position={0} isLast={false} />
    )
    expect(getByRole("link")).toHaveAttribute("href", "/agents")
    expect(getByText("[Early Access]")).toBeInTheDocument()
  })

  test("renders a coming soon item as a button with a label", () => {
    const { getByRole, getByText, queryByRole } = render(
      <HomepageWhatsNewRow item={comingSoonItem} position={0} isLast={false} />
    )
    expect(getByRole("button")).toBeInTheDocument()
    expect(queryByRole("link")).not.toBeInTheDocument()
    expect(getByText("[Soon]")).toBeInTheDocument()
  })

  test("renders a border unless it's the last row", () => {
    const { getByRole, rerender } = render(
      <HomepageWhatsNewRow item={releasedItem} position={0} isLast={false} />
    )
    expect(getByRole("link")).toHaveClass("border-b")
    rerender(<HomepageWhatsNewRow item={releasedItem} position={0} isLast />)
    expect(getByRole("link")).not.toHaveClass("border-b")
  })
})

describe("clicking", () => {
  test("tracks a click on a released item without opening the modal", () => {
    const { getByRole } = render(
      <HomepageWhatsNewRow item={releasedItem} position={2} isLast={false} />
    )
    fireEvent.click(getByRole("link"))
    expect(mockTrack).toHaveBeenCalledWith({
      event: {
        event: "whats_new_item_click",
        options: {
          item_title: "Audit logs",
          item_tag: "Medusa Cloud",
          item_link: "/audit-logs",
          item_date: "2026-11-06",
          item_coming_soon: false,
          item_early_access: false,
          item_position: 2,
        },
      },
    })
    expect(mockSetModalProps).not.toHaveBeenCalled()
  })

  test("tracks a click on a coming soon item and opens the newsletter", () => {
    const { getByRole } = render(
      <HomepageWhatsNewRow item={comingSoonItem} position={1} isLast={false} />
    )
    fireEvent.click(getByRole("button"))
    expect(mockTrack).toHaveBeenCalledWith({
      event: {
        event: "whats_new_item_click",
        options: expect.objectContaining({
          item_link: null,
          item_date: null,
          item_coming_soon: true,
        }),
      },
    })

    const { title, children } = mockSetModalProps.mock.calls[0][0]
    expect(title).toBe("Bundles is coming soon")
    const { getByTestId } = render(children)
    expect(getByTestId("newsletter-form")).toHaveAttribute(
      "data-auto-focus",
      "true"
    )
  })
})
