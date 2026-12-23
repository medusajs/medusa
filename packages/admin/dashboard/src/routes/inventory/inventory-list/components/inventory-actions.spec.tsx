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
import { AdminInventoryItem } from "@medusajs/types"

import { InventoryActions } from "./inventory-actions"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => ({
  usePrompt: () => async () => true,
  toast: {
    success: vi.fn(),
    error: mocks.toastError,
  },
}))

vi.mock("../../../../components/common/action-menu", () => ({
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

vi.mock("../../../../hooks/api/inventory", () => ({
  useDeleteInventoryItem: () => ({ mutateAsync: mocks.mutateAsync }),
}))

const item = { id: "iitem_1" } as unknown as AdminInventoryItem

describe("InventoryActions", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the error in a toast when deleting the inventory item fails", async () => {
    mocks.mutateAsync.mockImplementation(
      async (_values: unknown, options?: { onError?: (e: Error) => void }) => {
        options?.onError?.(new Error("Not allowed"))
      }
    )

    render(<InventoryActions item={item} canUpdate={false} canDelete />)

    fireEvent.click(screen.getByRole("button", { name: "actions.delete" }))

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
      expect(mocks.toastError).toHaveBeenCalledWith("Not allowed")
    })
  })
})
