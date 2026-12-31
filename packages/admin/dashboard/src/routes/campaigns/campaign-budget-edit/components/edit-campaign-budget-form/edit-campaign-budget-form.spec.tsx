// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Controller } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AdminCampaign } from "@medusajs/types"

import { EditCampaignBudgetForm } from "./edit-campaign-budget-form"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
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
    RouteDrawer: {
      Form: Passthrough,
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
  useUpdateCampaign: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
}))

const campaign = {
  id: "camp_1",
  name: "Summer",
  budget: {
    type: "spend",
    currency_code: "usd",
    limit: 99.5,
  },
} as unknown as AdminCampaign

const renderForm = () => {
  const { container } = render(<EditCampaignBudgetForm campaign={campaign} />)

  return {
    container,
    limitInput: container.querySelector(
      'input[name="limit"]'
    ) as HTMLInputElement,
  }
}

const submitAndGetLimit = async (container: HTMLElement) => {
  fireEvent.submit(container.querySelector("form")!)

  await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1))

  return mocks.mutateAsync.mock.calls[0][0].budget.limit
}

describe("EditCampaignBudgetForm", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("keeps the decimals of a spend budget limit typed in the field", async () => {
    const { container, limitInput } = renderForm()

    await userEvent.clear(limitInput)
    await userEvent.type(limitInput, "120.75")

    expect(limitInput.value).toBe("120.75")
    expect(await submitAndGetLimit(container)).toBe(120.75)
  })

  it("keeps a decimal spend budget limit after focusing and leaving the field", async () => {
    const { container, limitInput } = renderForm()

    await userEvent.click(limitInput)
    await userEvent.tab()

    expect(await submitAndGetLimit(container)).toBe(99.5)
  })

  it("removes the limit when the spend budget limit is cleared", async () => {
    const { container, limitInput } = renderForm()

    await userEvent.clear(limitInput)

    expect(await submitAndGetLimit(container)).toBeNull()
  })
})
