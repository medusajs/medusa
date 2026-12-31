// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Controller } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CreateCampaignForm } from "./create-campaign-form"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  i18n: { language: "en" },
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
  DatePicker: () => null,
  RadioGroup: Object.assign(() => null, { ChoiceBox: () => null }),
  Select: Object.assign(() => null, {
    Trigger: () => null,
    Value: () => null,
    Content: () => null,
    Item: () => null,
  }),
  toast: {
    success: vi.fn(),
    error: vi.fn(),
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
    Item: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Control: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ErrorMessage: () => null,
  },
}))

vi.mock("../../../../../components/modals", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )

  return {
    RouteFocusModal: {
      Form: Passthrough,
      Header: Passthrough,
      Title: Passthrough,
      Description: Passthrough,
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

vi.mock("../../../../../hooks/api/campaigns", () => ({
  useCreateCampaign: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
}))

vi.mock("../../../../../hooks/api/store", () => ({
  useStore: () => ({ store: { supported_currencies: [] } }),
}))

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

vi.mock("../../../common/constants", () => ({
  DEFAULT_CAMPAIGN_VALUES: {
    name: "",
    description: "",
    campaign_identifier: "",
    starts_at: null,
    ends_at: null,
    budget: {
      type: "spend",
      currency_code: "usd",
      limit: null,
      attribute: null,
    },
  },
}))

const renderForm = async () => {
  const { container } = render(<CreateCampaignForm />)

  await userEvent.type(
    container.querySelector('input[name="name"]') as HTMLInputElement,
    "Summer"
  )
  await userEvent.type(
    container.querySelector(
      'input[name="campaign_identifier"]'
    ) as HTMLInputElement,
    "SUMMER"
  )

  return {
    container,
    limitInput: container.querySelector(
      'input[name="budget.limit"]'
    ) as HTMLInputElement,
  }
}

const submitAndGetBudget = async (container: HTMLElement) => {
  fireEvent.submit(container.querySelector("form")!)

  await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1))

  return mocks.mutateAsync.mock.calls[0][0].budget
}

describe("CreateCampaignForm", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    mocks.i18n.language = "en"
  })

  it("keeps the decimals of a spend budget limit", async () => {
    const { container, limitInput } = await renderForm()

    await userEvent.type(limitInput, "99.50")

    expect(limitInput.value).toBe("99.50")
    expect((await submitAndGetBudget(container)).limit).toBe(99.5)
  })

  it("reads a spend budget limit with the decimal sign of the admin language", async () => {
    mocks.i18n.language = "tr"

    const { container, limitInput } = await renderForm()

    await userEvent.type(limitInput, "99,50")

    expect((await submitAndGetBudget(container)).limit).toBe(99.5)
  })

  it("creates the campaign without a limit when the spend budget limit is cleared", async () => {
    const { container, limitInput } = await renderForm()

    await userEvent.type(limitInput, "50")
    await userEvent.clear(limitInput)

    expect((await submitAndGetBudget(container)).limit).toBeUndefined()
  })
})
