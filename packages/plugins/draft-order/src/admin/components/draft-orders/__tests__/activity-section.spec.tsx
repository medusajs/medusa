import { HttpTypes } from "@medusajs/types"
import { TooltipProvider } from "@medusajs/ui"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"

import { ActivitySection } from "../activity-section"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => `t(${key})` }),
}))

jest.mock("@medusajs/dashboard/hooks", () => ({
  useDate: () => ({
    getFullDate: ({ date }: { date: string }) => date,
    getRelativeDate: (date: string) => date,
  }),
  usePermissions: () => ({
    hasPermission: () => true,
    hasAllPermissions: () => true,
  }),
}))

const mockUseUser = jest.fn()

jest.mock("../../../hooks/api/users", () => ({
  useUser: (id: string, query: unknown, options: { enabled?: boolean }) =>
    mockUseUser(id, query, options),
}))

const order = {
  id: "order_1",
  created_at: "2024-01-01T00:00:00.000Z",
} as HttpTypes.AdminOrder

const buildChange = (confirmedBy: string) =>
  ({
    id: "ordch_1",
    change_type: "edit",
    created_at: "2024-01-02T00:00:00.000Z",
    confirmed_at: "2024-01-02T00:00:00.000Z",
    confirmed_by: confirmedBy,
    actions: [
      {
        action: "ITEM_ADD",
        ordering: 1,
        details: { quantity: 1 },
      },
    ],
  }) as unknown as HttpTypes.AdminOrderChange

const render = (confirmedBy: string) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <TooltipProvider>
        <ActivitySection order={order} changes={[buildChange(confirmedBy)]} />
      </TooltipProvider>
    </MemoryRouter>
  )

describe("ActivitySection", () => {
  beforeEach(() => {
    mockUseUser.mockReset()
  })

  it("should render an edit confirmed by a secret API key without looking it up as a user", () => {
    mockUseUser.mockImplementation((id, _query, options) => {
      if (options?.enabled === false) {
        return { user: undefined, isPending: true, isError: false }
      }

      return {
        user: undefined,
        isPending: false,
        isError: true,
        error: new Error(`User with id: ${id} was not found`),
      }
    })

    const html = render("apk_123")

    expect(html).toContain("t(draftOrders.activity.items.added)")
    expect(html).not.toContain("t(fields.by)")
    expect(mockUseUser).not.toHaveBeenCalledWith(
      "apk_123",
      undefined,
      expect.objectContaining({ enabled: true })
    )
  })

  it("should not crash when the user lookup fails", () => {
    mockUseUser.mockReturnValue({
      user: undefined,
      isPending: false,
      isError: true,
      error: new Error("User with id: user_123 was not found"),
    })

    const html = render("user_123")

    expect(html).toContain("t(draftOrders.activity.items.added)")
    expect(html).not.toContain("t(fields.by)")
  })

  it("should show the user who confirmed the edit", () => {
    mockUseUser.mockReturnValue({
      user: { id: "user_123", first_name: "Jane", last_name: "Doe" },
      isPending: false,
      isError: false,
    })

    const html = render("user_123")

    expect(html).toContain("t(fields.by)")
    expect(html).toContain("Jane")
    expect(html).toContain("/settings/users/user_123")
  })
})
