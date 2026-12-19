// @vitest-environment jsdom
import React from "react"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AdminPromotion } from "@medusajs/types"

import { EditRulesWrapper } from "./edit-rules-wrapper"

const mocks = vi.hoisted(() => ({
  updatePromotion: vi.fn(),
  addPromotionRules: vi.fn(),
  removePromotionRules: vi.fn(),
  updatePromotionRules: vi.fn(),
  handleSuccess: vi.fn(),
  toastError: vi.fn(),
  handleSubmit: undefined as
    | undefined
    | ((
        rulesToRemove?: { id: string; disguised: boolean; attribute: string }[]
      ) => (data: { rules: unknown[] }) => Promise<void>),
}))

vi.mock("@medusajs/ui", () => ({
  toast: {
    success: vi.fn(),
    error: mocks.toastError,
  },
}))

vi.mock("../../../../../../components/modals", () => ({
  useRouteModal: () => ({ handleSuccess: mocks.handleSuccess }),
}))

vi.mock("../../../../../../hooks/api/promotions", () => ({
  useUpdatePromotion: () => ({ mutateAsync: mocks.updatePromotion }),
  usePromotionAddRules: () => ({ mutateAsync: mocks.addPromotionRules }),
  usePromotionRemoveRules: () => ({ mutateAsync: mocks.removePromotionRules }),
  usePromotionUpdateRules: () => ({
    mutateAsync: mocks.updatePromotionRules,
    isPending: false,
  }),
}))

vi.mock("../edit-rules-form", () => ({
  EditRulesForm: ({
    handleSubmit,
  }: {
    handleSubmit: typeof mocks.handleSubmit
  }) => {
    mocks.handleSubmit = handleSubmit
    return null
  },
}))

const promotion = { id: "promo_1" } as unknown as AdminPromotion

describe("EditRulesWrapper", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the error in a toast and keeps the drawer open when saving the rules fails", async () => {
    mocks.addPromotionRules.mockRejectedValue(new Error("Failed to fetch"))

    render(
      <EditRulesWrapper promotion={promotion} rules={[]} ruleType="rules" />
    )

    await mocks.handleSubmit!([
      { id: "rule_1", disguised: false, attribute: "x" },
    ])({
      rules: [{ attribute: "customer_group", operator: "in", values: ["a"] }],
    })

    expect(mocks.toastError).toHaveBeenCalledWith("Failed to fetch")
    expect(mocks.removePromotionRules).not.toHaveBeenCalled()
    expect(mocks.handleSuccess).not.toHaveBeenCalled()
  })
})
