// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Controller } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { EditPromotionDetailsForm } from "./edit-promotion-details-form"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  i18n: { language: "en" },
  handleSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: mocks.i18n,
  }),
  Trans: () => null,
}))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@medusajs/ui")>()),
  Button: ({
    children,
    isLoading: _isLoading,
    ...props
  }: React.ComponentProps<"button"> & { isLoading?: boolean }) => (
    <button {...props}>{children}</button>
  ),
  RadioGroup: Object.assign(() => null, { ChoiceBox: () => null }),
  toast: {
    success: vi.fn(),
    error: mocks.toastError,
  },
}))

vi.mock("../../../../../components/common/form", () => ({
  Form: {
    Field: ({ control, name, render }: any) => (
      <Controller control={control} name={name} render={render} />
    ),
    Label: ({ children }: { children: React.ReactNode }) => (
      <label>{children}</label>
    ),
    Hint: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
    Item: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Control: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ErrorMessage: () => null,
  },
}))

vi.mock("../../../../../components/common/switch-box", () => ({
  SwitchBox: () => null,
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

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

const promotion = {
  id: "promo_1",
  code: "SUMMER",
  type: "standard",
  status: "draft",
  is_automatic: false,
  is_tax_inclusive: false,
  application_method: {
    type: "fixed",
    value: 10,
    currency_code: "eur",
    allocation: "across",
    target_type: "order",
    max_quantity: null,
  },
} as unknown as HttpTypes.AdminPromotion

const submitAmount = async (amount: string) => {
  const { container } = render(<EditPromotionDetailsForm promotion={promotion} />)
  const input = container.querySelector(
    'input[inputmode="decimal"]'
  ) as HTMLInputElement

  await userEvent.type(input, amount, {
    initialSelectionStart: 0,
    initialSelectionEnd: input.value.length,
  })
  fireEvent.submit(container.querySelector("form")!)

  await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1))

  return mocks.mutateAsync.mock.calls[0][0].application_method.value
}

describe("EditPromotionDetailsForm", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    mocks.i18n.language = "en"
  })

  it("reads a fixed amount with the decimal sign of the admin language", async () => {
    mocks.i18n.language = "tr"

    expect(await submitAmount("99,90")).toBe(99.9)
  })

  it("reads a fixed amount with a decimal point when the admin language uses one", async () => {
    expect(await submitAmount("99.90")).toBe(99.9)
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
