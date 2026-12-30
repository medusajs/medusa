// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { PromotionGeneralSection } from "./promotion-general-section"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  navigate: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock("@medusajs/ui", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  )

  return {
    Badge: Passthrough,
    Container: Passthrough,
    Copy: Passthrough,
    Heading: Passthrough,
    StatusBadge: Passthrough,
    Text: Passthrough,
    usePrompt: () => async () => true,
    toast: {
      success: vi.fn(),
      error: mocks.toastError,
    },
  }
})

vi.mock("../../../../../components/common/action-menu", () => ({
  ActionMenu: ({
    groups,
  }: {
    groups: { actions: { label: string; onClick?: () => void }[] }[]
  }) => (
    <>
      {groups.flatMap((group) =>
        group.actions.map((action) => (
          <button key={action.label} onClick={action.onClick}>
            {action.label}
          </button>
        ))
      )}
    </>
  ),
}))

vi.mock("../../../../../hooks/api/promotions", () => ({
  useDeletePromotion: () => ({ mutateAsync: mocks.mutateAsync }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  usePromotionPermissions: () => ({ canUpdate: false, canDelete: true }),
}))

vi.mock("../../../../../lib/promotions", () => ({
  getPromotionStatus: () => ["green", "active"],
}))

const promotion = {
  id: "promo_1",
  code: "PROMO",
  type: "standard",
  is_automatic: false,
  application_method: {
    type: "percentage",
    value: 10,
    allocation: "each",
  },
} as unknown as HttpTypes.AdminPromotion

describe("PromotionGeneralSection", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the error in a toast when deleting the promotion fails", async () => {
    mocks.mutateAsync.mockImplementation(
      async (_values: unknown, options?: { onError?: (e: Error) => void }) => {
        options?.onError?.(new Error("Failed to fetch"))
      }
    )

    render(<PromotionGeneralSection promotion={promotion} />)

    fireEvent.click(screen.getByRole("button", { name: "actions.delete" }))

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
      expect(mocks.toastError).toHaveBeenCalledWith("Failed to fetch")
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})
