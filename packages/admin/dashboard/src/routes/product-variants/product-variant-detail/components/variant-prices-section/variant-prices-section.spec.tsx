// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { HttpTypes } from "@medusajs/types"
import { afterEach, describe, expect, it, vi } from "vitest"

import { VariantPricesSection } from "./variant-prices-section"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { current: number; total: number }) =>
      options ? `${options.current} of ${options.total}` : key,
  }),
}))

vi.mock("@medusajs/ui", () => ({
  Button: ({
    children,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
  Container: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Heading: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))

vi.mock("../../../../../components/common/action-menu", () => ({
  ActionMenu: () => null,
}))
vi.mock("../../../../../components/common/empty-table-content", () => ({
  NoRecords: () => <div>No prices</div>,
}))
vi.mock("../../../../../providers/permissions-provider", () => ({
  usePermissions: () => ({ hasAllPermissions: () => false }),
}))
vi.mock("../../../../../hooks/api/regions", () => ({
  useRegions: () => ({
    regions: [
      { id: "reg_fr", name: "France" },
      { id: "reg_it", name: "Italy" },
    ],
  }),
}))
vi.mock("../../../../../lib/money-amount-helpers", () => ({
  getLocaleAmount: (amount: number, currency: string) =>
    `${currency.toUpperCase()} ${amount}`,
}))

const renderPrices = (prices: unknown[]) =>
  render(
    <VariantPricesSection
      variant={
        {
          id: "variant_1",
          product_id: "prod_1",
          prices,
        } as unknown as HttpTypes.AdminProductVariant
      }
    />
  )

afterEach(cleanup)

describe("VariantPricesSection", () => {
  it("shows default and regional prices with their scopes", () => {
    renderPrices([
      { id: "default", currency_code: "usd", amount: 10, rules: {} },
      {
        id: "fr",
        currency_code: "eur",
        amount: 20,
        rules: { region_id: "reg_fr" },
      },
      {
        id: "it",
        currency_code: "eur",
        amount: 30,
        rules: { region_id: "reg_it" },
      },
    ])

    expect(screen.getByText("France · EUR")).toBeTruthy()
    expect(screen.getByText("EUR 20")).toBeTruthy()
    expect(screen.getByText("Italy · EUR")).toBeTruthy()
    expect(screen.getByText("EUR 30")).toBeTruthy()
    expect(screen.getByText("fields.default · USD")).toBeTruthy()
  })

  it("keeps rule-based and unresolved-region prices available through pagination", () => {
    renderPrices([
      { id: "default", currency_code: "usd", amount: 10, rules: {} },
      {
        id: "fr",
        currency_code: "eur",
        amount: 8,
        rules: { region_id: "reg_fr" },
      },
      {
        id: "it",
        currency_code: "eur",
        amount: 9,
        rules: { region_id: "reg_it" },
      },
      {
        id: "unknown",
        currency_code: "gbp",
        amount: 7,
        rules: { region_id: "reg_missing" },
      },
    ])

    expect(screen.getByText("3 of 4")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "actions.showMore" }))
    expect(screen.getByText("fields.region: reg_missing · GBP")).toBeTruthy()
    expect(screen.getByText("France · EUR")).toBeTruthy()
    expect(screen.getByText("Italy · EUR")).toBeTruthy()
    expect(screen.getByText("4 of 4")).toBeTruthy()
  })

  it("shows the empty state when no prices are returned", () => {
    renderPrices([])
    expect(screen.getByText("No prices")).toBeTruthy()
  })

  it("includes other price rules and quantity limits in the label", () => {
    renderPrices([
      {
        id: "group",
        currency_code: "usd",
        amount: 10,
        rules: { customer_group_id: "group_1" },
        min_quantity: 5,
        max_quantity: 10,
      },
    ])

    expect(
      screen.getByText(
        "customer group id: group_1 · fields.quantity ≥ 5 · fields.quantity ≤ 10 · USD"
      )
    ).toBeTruthy()
  })
})
