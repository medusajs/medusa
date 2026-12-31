import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock data
const snippet = "generated snippet"
let copiedText: string | undefined

// mock functions
const mockHandleCopy = vi.fn()
const mockUseGenerateSnippet = vi.fn((options: unknown) => ({ snippet }))

// mock components
vi.mock("docs-ui", () => ({
  H2: ({ children, id }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h2 id={id}>{children}</h2>
  ),
  H3: ({ children, id }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 id={id}>{children}</h3>
  ),
  DropdownMenu: ({
    dropdownButtonContent,
    menuItems,
  }: {
    dropdownButtonContent: React.ReactNode
    menuItems: { title: string; action: () => void }[]
  }) => (
    <div>
      <div data-testid="dropdown-button">{dropdownButtonContent}</div>
      {menuItems.map((item) => (
        <button key={item.title} onClick={item.action}>
          {item.title}
        </button>
      ))}
    </div>
  ),
  useCopy: (text: string) => ({
    handleCopy: () => mockHandleCopy(text),
    isCopied: copiedText === text,
  }),
  useGenerateSnippet: (options: unknown) => mockUseGenerateSnippet(options),
}))
vi.mock("@medusajs/icons", () => ({
  Brackets: () => <svg />,
  CheckCircle: () => <svg data-testid="copied-icon" />,
  SquareTwoStack: () => <svg data-testid="copy-icon" />,
  Tag: () => <svg />,
}))

import { EventHeader } from ".."

const eventName = "order.placed"
const payload = "{ id }"

beforeEach(() => {
  vi.clearAllMocks()
  copiedText = undefined
})

describe("rendering", () => {
  test.each([
    ["2", 2],
    ["3", 3],
  ] as const)("renders a level %s heading", (headerLvl, level) => {
    const { getByRole } = render(
      <EventHeader
        headerLvl={headerLvl}
        headerProps={{ id: "order-placed" }}
        eventName={eventName}
        payload={payload}
      />
    )
    const heading = getByRole("heading", { level })
    expect(heading).toHaveTextContent(eventName)
    expect(heading).toHaveAttribute("id", "order-placed")
  })

  test("prefers the header's children over the event name", () => {
    const { getByRole } = render(
      <EventHeader
        headerLvl="2"
        headerProps={{ id: "order-placed", children: "Custom title" }}
        eventName={eventName}
        payload={payload}
      />
    )
    expect(getByRole("heading").textContent).toBe("Custom title")
  })

  test.each([
    ["copy", undefined, "copy-icon"],
    ["copied", eventName, "copied-icon"],
    ["copied", snippet, "copied-icon"],
  ])("shows the %s icon when copied text is %s", (_, copied, icon) => {
    copiedText = copied
    const { getByTestId } = render(
      <EventHeader
        headerLvl="2"
        headerProps={{ id: "order-placed" }}
        eventName={eventName}
        payload={payload}
      />
    )
    expect(getByTestId("dropdown-button")).toContainElement(getByTestId(icon))
  })
})

describe("copying", () => {
  test("generates a subscriber snippet for the event", () => {
    render(
      <EventHeader
        headerLvl="2"
        headerProps={{ id: "order-placed" }}
        eventName={eventName}
        payload={payload}
      />
    )
    expect(mockUseGenerateSnippet).toHaveBeenCalledWith({
      type: "subscriber",
      options: { event: eventName, payload },
    })
  })

  test.each([
    ["Copy event name", eventName],
    ["Copy subscriber for event", snippet],
  ])("%s copies the expected text", (title, text) => {
    const { getByText } = render(
      <EventHeader
        headerLvl="2"
        headerProps={{ id: "order-placed" }}
        eventName={eventName}
        payload={payload}
      />
    )
    fireEvent.click(getByText(title))
    expect(mockHandleCopy).toHaveBeenCalledOnce()
    expect(mockHandleCopy).toHaveBeenCalledWith(text)
  })
})
