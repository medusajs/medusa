// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Controller } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CreatePromotionForm } from "./create-promotion-form"

const mocks = vi.hoisted(() => ({
  createPromotion: vi.fn(),
  i18n: { language: "en" },
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: mocks.i18n,
  }),
  Trans: () => null,
}))

vi.mock("@medusajs/ui", async (importOriginal) => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  )

  return {
    ...(await importOriginal<typeof import("@medusajs/ui")>()),
    Button: ({
      children,
      isLoading: _isLoading,
      ...props
    }: React.ComponentProps<"button"> & { isLoading?: boolean }) => (
      <button {...props}>{children}</button>
    ),
    RadioGroup: Object.assign(() => null, { ChoiceBox: () => null }),
    Switch: () => null,
    ProgressTabs: Object.assign(Passthrough, {
      List: Passthrough,
      Trigger: Passthrough,
      Content: Passthrough,
    }),
    toast: { success: vi.fn(), error: vi.fn() },
  }
})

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

vi.mock("../../../../../components/modals", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  )

  return {
    RouteFocusModal: {
      Form: Passthrough,
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      Close: Passthrough,
    },
    useRouteModal: () => ({ handleSuccess: vi.fn() }),
  }
})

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
  useCreatePromotion: () => ({ mutateAsync: mocks.createPromotion }),
}))

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

vi.mock("../../../common/edit-rules/components/rules-form-field", () => ({
  RulesFormField: ({ form }: any) => {
    form.setValue("application_method.currency_code", "eur")
    return null
  },
}))

vi.mock(
  "../../../promotion-add-campaign/components/add-campaign-promotion-form",
  () => ({ AddCampaignPromotionFields: () => null })
)

const submitAmount = async (amount: string) => {
  const { container } = render(<CreatePromotionForm />)

  await userEvent.type(
    container.querySelector('input[placeholder="SUMMER15"]')!,
    "SUMMER"
  )
  await userEvent.type(
    container.querySelector('input[inputmode="decimal"]')!,
    amount
  )
  fireEvent.submit(container.querySelector("form")!)

  await waitFor(() => expect(mocks.createPromotion).toHaveBeenCalledTimes(1))

  return mocks.createPromotion.mock.calls[0][0].application_method.value
}

describe("CreatePromotionForm", () => {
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
})
