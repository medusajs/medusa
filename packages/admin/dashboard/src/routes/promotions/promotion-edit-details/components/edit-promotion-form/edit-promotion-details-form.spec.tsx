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
import { AdminPromotion } from "@medusajs/types"

import { EditPromotionDetailsForm } from "./edit-promotion-details-form"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  handleSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  Trans: () => null,
}))

vi.mock("@medusajs/ui", () => {
  const ChoiceBox = () => null
  const RadioGroup = Object.assign(() => null, { ChoiceBox })

  return {
    Button: ({
      children,
      isLoading: _isLoading,
      ...props
    }: React.ComponentProps<"button"> & { isLoading?: boolean }) => (
      <button {...props}>{children}</button>
    ),
    CurrencyInput: () => null,
    Input: () => null,
    RadioGroup,
    Text: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
    toast: {
      success: vi.fn(),
      error: mocks.toastError,
    },
  }
})

vi.mock("../../../../../components/common/form", () => ({
  Form: {
    Label: ({ children }: { children: React.ReactNode }) => (
      <label>{children}</label>
    ),
    Field: ({
      render,
    }: {
      render: (props: { field: object }) => React.ReactNode
    }) => <>{render({ field: {} })}</>,
    Item: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Control: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ErrorMessage: () => null,
  },
}))

vi.mock("../../../../../components/inputs/percentage-input", () => ({
  DeprecatedPercentageInput: () => null,
}))

vi.mock("../../../../../components/common/switch-box", () => ({
  SwitchBox: () => null,
}))

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

vi.mock("../../../../../components/modals", () => ({
  RouteDrawer: {
    Form: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Body: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Footer: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Close: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  },
  useRouteModal: () => ({ handleSuccess: mocks.handleSuccess }),
}))

vi.mock("../../../../../components/utilities/keybound-form", () => ({
  KeyboundForm: ({
    children,
    onSubmit,
  }: {
    children: React.ReactNode
    onSubmit: React.FormEventHandler<HTMLFormElement>
  }) => <form onSubmit={onSubmit}>{children}</form>,
}))

vi.mock("../../../../../hooks/api/promotions", () => ({
  useUpdatePromotion: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
}))

const promotion = {
  id: "promo_1",
  code: "PROMO",
  type: "standard",
  status: "active",
  is_automatic: false,
  is_tax_inclusive: false,
  application_method: {
    type: "percentage",
    value: 10,
    allocation: "across",
    target_type: "order",
    max_quantity: null,
  },
} as unknown as AdminPromotion

describe("EditPromotionDetailsForm", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the error in a toast when updating the promotion fails", async () => {
    mocks.mutateAsync.mockImplementation(
      async (_values: unknown, options?: { onError?: (e: Error) => void }) => {
        options?.onError?.(new Error("Failed to fetch"))
      }
    )

    render(<EditPromotionDetailsForm promotion={promotion} />)

    fireEvent.click(screen.getByRole("button", { name: "actions.save" }))

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
      expect(mocks.toastError).toHaveBeenCalledWith("Failed to fetch")
    })
    expect(mocks.handleSuccess).not.toHaveBeenCalled()
  })
})
